from unittest.mock import patch

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from .models import Choice, Question


class SurveyCreationTests(APITestCase):
    url = '/api/questions/create-survey/'

    def test_creates_question_and_its_ordered_choices(self):
        response = self.client.post(
            self.url,
            {'question_text': ' Where should we go? ', 'options': [' Park ', 'Museum']},
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        question = Question.objects.get(pk=response.data['id'])
        self.assertEqual(question.question_text, 'Where should we go?')
        self.assertEqual(
            list(question.choice_set.order_by('pk').values_list('choice_text', flat=True)),
            ['Park', 'Museum'],
        )
        self.assertEqual(self.client.get('/api/questions/').data[0]['id'], question.pk)

    def test_invalid_answers_leave_the_database_unchanged(self):
        invalid_options = [
            ['One'],
            ['One', ' one '],
            ['One', ' '],
            ['One', 'x' * 201],
            [str(number) for number in range(6)],
        ]
        for options in invalid_options:
            with self.subTest(options=options):
                response = self.client.post(
                    self.url, {'question_text': 'Pick one', 'options': options}, format='json'
                )
                self.assertEqual(response.status_code, 400)
        self.assertFalse(Question.objects.exists())
        self.assertFalse(Choice.objects.exists())

    def test_rolls_back_question_when_choices_cannot_be_written(self):
        with patch('polls.serializers.Choice.objects.bulk_create', side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self.client.post(
                    self.url, {'question_text': 'Pick one', 'options': ['One', 'Two']}, format='json'
                )

        self.assertFalse(Question.objects.exists())
        self.assertFalse(Choice.objects.exists())

    def test_existing_question_endpoint_accepts_staff_requests(self):
        self.client.force_authenticate(get_user_model().objects.create_user(
            username='staff', is_staff=True
        ))
        response = self.client.post(
            '/api/questions/', {'question_text': 'Existing client'}, format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(Question.objects.filter(pk=response.data['id']).exists())

    def test_anonymous_visitors_cannot_delete_surveys_or_change_votes(self):
        question = Question.objects.create(question_text='Pick one')
        choice = Choice.objects.create(question=question, choice_text='One')

        response = self.client.delete(f'/api/questions/{question.pk}/')
        self.assertEqual(response.status_code, 403)
        response = self.client.patch(f'/api/choices/{choice.pk}/', {'votes': 1}, format='json')
        self.assertEqual(response.status_code, 403)

        self.assertTrue(Question.objects.filter(pk=question.pk).exists())
        choice.refresh_from_db()
        self.assertEqual(choice.votes, 0)
