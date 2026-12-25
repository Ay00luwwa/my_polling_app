from django.db import transaction
from django.db.models import F
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import SAFE_METHODS, AllowAny, IsAdminUser
from rest_framework.response import Response
from .models import Ballot, Choice, Question
from .serializers import ChoiceSerializer, QuestionSerializer, SurveyCreateSerializer, VoteSerializer


class PublicReadStaffWrite(IsAdminUser):
    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or super().has_permission(request, view)


class QuestionViewSet(viewsets.ModelViewSet):
    queryset = Question.objects.all().order_by('-pub_date')
    serializer_class = QuestionSerializer
    permission_classes = [PublicReadStaffWrite]

    @action(
        detail=False,
        methods=['post'],
        url_path='create-survey',
        serializer_class=SurveyCreateSerializer,
        permission_classes=[AllowAny],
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

    @action(detail=True, methods=['post'], serializer_class=VoteSerializer, permission_classes=[AllowAny])
    def vote(self, request, pk=None):
        question = self.get_object()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        choice = get_object_or_404(question.choice_set, pk=serializer.validated_data['choice_id'])

        with transaction.atomic():
            ballot, created = Ballot.objects.get_or_create(
                question=question,
                voter_token=serializer.validated_data['voter_token'],
                defaults={'choice': choice},
            )
            if created:
                question.choice_set.filter(pk=choice.pk).update(votes=F('votes') + 1)

        return Response(
            {'choice_id': ballot.choice_id},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ChoiceViewSet(viewsets.ModelViewSet):
    queryset = Choice.objects.all()
    serializer_class = ChoiceSerializer
    permission_classes = [PublicReadStaffWrite]
