from django.db import transaction
from rest_framework import serializers
from .models import Question, Choice, Survey

MAX_QUESTIONS = 10


class QuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Question
        fields = '__all__'
        extra_kwargs = {'survey': {'required': False}}

    @transaction.atomic
    def create(self, validated_data):
        if 'survey' not in validated_data:
            validated_data['survey'] = Survey.objects.create(title=validated_data['question_text'])
        return super().create(validated_data)


class ChoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = '__all__'


class VoteSerializer(serializers.Serializer):
    choice_id = serializers.IntegerField(min_value=1)
    voter_token = serializers.UUIDField()


class SurveyVoteSerializer(serializers.Serializer):
    choice_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=100)
    voter_token = serializers.UUIDField()


class QuestionWithOptionsSerializer(serializers.ModelSerializer):
    options = serializers.ListField(
        child=serializers.CharField(max_length=200, trim_whitespace=True),
        min_length=2,
        max_length=5,
        write_only=True,
    )

    class Meta:
        model = Question
        fields = ('id', 'question_text', 'pub_date', 'options')
        read_only_fields = ('pub_date',)

    def validate_options(self, options):
        if len({option.lower() for option in options}) != len(options):
            raise serializers.ValidationError('Answer options must be distinct.')
        return options

    @transaction.atomic
    def create(self, validated_data):
        """Create a survey holding just this question (the original API)."""
        survey = Survey.objects.create(title=validated_data['question_text'])
        return create_question(survey, validated_data)


def create_question(survey, data):
    question = Question.objects.create(
        survey=survey, question_text=data['question_text'], pub_date=survey.pub_date
    )
    Choice.objects.bulk_create([
        Choice(question=question, choice_text=option)
        for option in data['options']
    ])
    return question


class SurveySerializer(serializers.ModelSerializer):
    question_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Survey
        fields = ('id', 'title', 'pub_date', 'question_count')


class SurveyCreateSerializer(serializers.ModelSerializer):
    title = serializers.CharField(max_length=200, required=False, allow_blank=True)
    questions = QuestionWithOptionsSerializer(many=True, write_only=True, min_length=1, max_length=MAX_QUESTIONS)

    class Meta:
        model = Survey
        fields = ('id', 'title', 'pub_date', 'questions')
        read_only_fields = ('pub_date',)

    @transaction.atomic
    def create(self, validated_data):
        questions = validated_data['questions']
        survey = Survey.objects.create(
            title=validated_data.get('title') or questions[0]['question_text']
        )
        for question in questions:
            create_question(survey, question)
        return survey


class QuestionResultsSerializer(serializers.ModelSerializer):
    choices = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = ('id', 'question_text', 'choices')

    def get_choices(self, question):
        # Sorted in Python so the view's prefetched rows are used.
        choices = sorted(question.choice_set.all(), key=lambda choice: choice.pk)
        return [
            {'id': choice.pk, 'choice_text': choice.choice_text, 'votes': choice.votes}
            for choice in choices
        ]


class SurveyResultsSerializer(serializers.ModelSerializer):
    questions = serializers.SerializerMethodField()

    class Meta:
        model = Survey
        fields = ('id', 'title', 'pub_date', 'questions')

    def get_questions(self, survey):
        questions = survey.questions.order_by('pk').prefetch_related('choice_set')
        return QuestionResultsSerializer(questions, many=True).data
