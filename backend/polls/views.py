from django.db import transaction
from django.db.models import Count, F
from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import SAFE_METHODS, AllowAny, IsAdminUser
from rest_framework.response import Response
from .models import Ballot, Choice, Question, Survey
from .serializers import (
    ChoiceSerializer,
    QuestionSerializer,
    QuestionWithOptionsSerializer,
    SurveyCreateSerializer,
    SurveyResultsSerializer,
    SurveySerializer,
    SurveyVoteSerializer,
    VoteSerializer,
)
from .throttles import SurveyCreationThrottle, SurveyVoteThrottle


class PublicReadStaffWrite(IsAdminUser):
    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or super().has_permission(request, view)


@transaction.atomic
def cast_ballot(choice, voter_token):
    """Record one vote per question and token, keeping any earlier answer."""
    ballot, created = Ballot.objects.get_or_create(
        question_id=choice.question_id,
        voter_token=voter_token,
        defaults={'choice': choice},
    )
    if created:
        Choice.objects.filter(pk=choice.pk).update(votes=F('votes') + 1)
    return ballot, created


class SurveyViewSet(
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.ReadOnlyModelViewSet,
):
    queryset = Survey.objects.all()
    permission_classes = [PublicReadStaffWrite]

    def get_permissions(self):
        if self.action == 'create':
            return [AllowAny()]
        return super().get_permissions()

    def get_throttles(self):
        if self.action == 'create':
            return [SurveyCreationThrottle()]
        return super().get_throttles()

    def get_serializer_class(self):
        return {
            'create': SurveyCreateSerializer,
            'retrieve': SurveyResultsSerializer,
            'vote': SurveyVoteSerializer,
        }.get(self.action, SurveySerializer)

    def get_queryset(self):
        if self.action != 'list':
            return super().get_queryset()
        return Survey.objects.annotate(question_count=Count('questions')).filter(
            question_count__gt=0
        ).order_by('-pub_date', '-pk')

    def retrieve(self, request, *args, **kwargs):
        response = super().retrieve(request, *args, **kwargs)
        response['Cache-Control'] = 'no-store'
        return response

    @action(detail=True, methods=['post'], permission_classes=[AllowAny], throttle_classes=[SurveyVoteThrottle])
    def vote(self, request, pk=None):
        survey = self.get_object()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        choice_ids = serializer.validated_data['choice_ids']
        # A fixed question order keeps concurrent voters from deadlocking.
        choices = list(
            Choice.objects.filter(question__survey=survey, pk__in=choice_ids).order_by('question_id')
        )
        # Questions without options cannot be answered, so they are not required.
        required = set(
            survey.questions.filter(choice__isnull=False).values_list('pk', flat=True)
        )
        answered = {choice.question_id for choice in choices}
        if not len(choice_ids) == len(choices) == len(answered) or answered != required:
            raise ValidationError({'choice_ids': 'Pick exactly one answer for every question in this survey.'})

        with transaction.atomic():
            ballots = [
                cast_ballot(choice, serializer.validated_data['voter_token'])
                for choice in choices
            ]
        return Response(
            {'choice_ids': [ballot.choice_id for ballot, _ in ballots]},
            status=(
                status.HTTP_201_CREATED if any(created for _, created in ballots)
                else status.HTTP_200_OK
            ),
        )


class QuestionViewSet(viewsets.ModelViewSet):
    queryset = Question.objects.all().order_by('-pub_date')
    serializer_class = QuestionSerializer
    permission_classes = [PublicReadStaffWrite]

    @action(
        detail=False,
        methods=['post'],
        url_path='create-survey',
        serializer_class=QuestionWithOptionsSerializer,
        permission_classes=[AllowAny],
        throttle_classes=[SurveyCreationThrottle],
    )
    def create_survey(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'])
    def results(self, request, pk=None):
        question = self.get_object()
        survey = QuestionSerializer(question).data
        survey['choices'] = ChoiceSerializer(question.choice_set.order_by('pk'), many=True).data
        return Response(survey, headers={'Cache-Control': 'no-store'})

    @action(
        detail=True,
        methods=['post'],
        serializer_class=VoteSerializer,
        permission_classes=[AllowAny],
        throttle_classes=[SurveyVoteThrottle],
    )
    def vote(self, request, pk=None):
        question = self.get_object()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        choice = get_object_or_404(question.choice_set, pk=serializer.validated_data['choice_id'])

        ballot, created = cast_ballot(choice, serializer.validated_data['voter_token'])
        return Response(
            {'choice_id': ballot.choice_id},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ChoiceViewSet(viewsets.ModelViewSet):
    queryset = Choice.objects.all()
    serializer_class = ChoiceSerializer
    permission_classes = [PublicReadStaffWrite]
