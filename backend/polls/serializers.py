from django.db import transaction
from rest_framework import serializers
from .models import Question, Choice

class QuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Question
        fields = '__all__'

class ChoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = '__all__'


class VoteSerializer(serializers.Serializer):
    choice_id = serializers.IntegerField(min_value=1)
    voter_token = serializers.UUIDField()


class SurveyCreateSerializer(serializers.ModelSerializer):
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
        options = validated_data.pop('options')
        question = Question.objects.create(**validated_data)
        Choice.objects.bulk_create([
            Choice(question=question, choice_text=option)
            for option in options
        ])
        return question
