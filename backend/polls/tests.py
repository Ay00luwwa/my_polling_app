from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Ballot, Choice, Question, RateLimitBucket, Survey
from .throttles import SurveyCreationThrottle, SurveyVoteThrottle


def add_question(text, survey=None):
    survey = survey or Survey.objects.create(title=text)
    return Question.objects.create(survey=survey, question_text=text)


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
        question = add_question('Pick one')
        choice = Choice.objects.create(question=question, choice_text='One')

        response = self.client.delete(f'/api/questions/{question.pk}/')
        self.assertEqual(response.status_code, 403)
        response = self.client.patch(f'/api/choices/{choice.pk}/', {'votes': 1}, format='json')
        self.assertEqual(response.status_code, 403)

        self.assertTrue(Question.objects.filter(pk=question.pk).exists())
        choice.refresh_from_db()
        self.assertEqual(choice.votes, 0)


class SurveyVotingTests(APITestCase):
    def setUp(self):
        self.question = add_question('Pick a day')
        self.first = Choice.objects.create(question=self.question, choice_text='Tuesday', votes=3)
        self.second = Choice.objects.create(question=self.question, choice_text='Wednesday')
        self.token = str(uuid4())
        self.url = f'/api/questions/{self.question.pk}/vote/'

    def vote(self, choice, token=None):
        return self.client.post(
            self.url, {'choice_id': choice.pk, 'voter_token': token or self.token}, format='json'
        )

    def test_retains_historical_votes_and_returns_latest_results(self):
        self.assertEqual(self.vote(self.first).status_code, 201)
        self.assertEqual(self.vote(self.second, str(uuid4())).status_code, 201)

        response = self.client.get(f'/api/questions/{self.question.pk}/results/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['Cache-Control'], 'no-store')
        self.assertEqual(
            [(choice['id'], choice['votes']) for choice in response.data['choices']],
            [(self.first.pk, 4), (self.second.pk, 1)],
        )
        self.assertNotIn('voter_token', response.data)

    def test_repeated_vote_returns_original_choice_without_incrementing(self):
        self.assertEqual(self.vote(self.first).status_code, 201)
        response = self.vote(self.second)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['choice_id'], self.first.pk)
        self.assertEqual(Ballot.objects.count(), 1)
        self.first.refresh_from_db()
        self.second.refresh_from_db()
        self.assertEqual(self.first.votes, 4)
        self.assertEqual(self.second.votes, 0)

    def test_refuses_an_option_belonging_to_another_survey(self):
        other = add_question('Pick another day')
        unrelated = Choice.objects.create(question=other, choice_text='Friday')
        self.assertEqual(self.vote(unrelated).status_code, 404)
        self.assertFalse(Ballot.objects.exists())

    def test_refuses_invalid_browser_token(self):
        self.assertEqual(self.vote(self.first, 'invalid').status_code, 400)
        self.assertFalse(Ballot.objects.exists())


class MultiQuestionSurveyTests(APITestCase):
    def payload(self, count=2, **extra):
        return {
            'questions': [
                {'question_text': f'Question {number}', 'options': ['Yes', 'No']}
                for number in range(count)
            ],
            **extra,
        }

    def publish(self, **kwargs):
        return self.client.post('/api/surveys/', self.payload(**kwargs), format='json')

    def test_publishes_lists_and_returns_questions_in_order(self):
        response = self.publish(count=3, title=' Team lunch ')
        self.assertEqual(response.status_code, 201)
        listed = self.client.get('/api/surveys/').data
        self.assertEqual([(s['title'], s['question_count']) for s in listed], [('Team lunch', 3)])

        response = self.client.get(f"/api/surveys/{response.data['id']}/")
        self.assertEqual(response.headers['Cache-Control'], 'no-store')
        self.assertEqual(
            [question['question_text'] for question in response.data['questions']],
            ['Question 0', 'Question 1', 'Question 2'],
        )
        self.assertEqual(
            [choice['choice_text'] for choice in response.data['questions'][2]['choices']], ['Yes', 'No']
        )

    def test_blank_title_uses_first_question(self):
        self.assertEqual(self.publish(title=' ').data['title'], 'Question 0')
        self.assertEqual(self.publish().data['title'], 'Question 0')

    def test_invalid_surveys_leave_the_database_unchanged(self):
        bad_second = self.payload()
        bad_second['questions'][1]['options'] = ['Same', 'same']
        for payload in (self.payload(count=0), self.payload(count=11), bad_second, {'title': 'Empty'}):
            with self.subTest(payload=payload):
                self.assertEqual(self.client.post('/api/surveys/', payload, format='json').status_code, 400)
        self.assertFalse(Survey.objects.exists())
        self.assertFalse(Question.objects.exists())

    def test_votes_once_on_every_question(self):
        url = f"/api/surveys/{self.publish().data['id']}/"
        first, second = [q['choices'] for q in self.client.get(url).data['questions']]
        token = str(uuid4())
        response = self.client.post(
            url + 'vote/', {'choice_ids': [second[1]['id'], first[0]['id']], 'voter_token': token}, format='json'
        )
        self.assertEqual(response.status_code, 201)
        response = self.client.post(
            url + 'vote/', {'choice_ids': [first[1]['id'], second[0]['id']], 'voter_token': token}, format='json'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['choice_ids'], [first[0]['id'], second[1]['id']])
        self.assertEqual(
            [[c['votes'] for c in q['choices']] for q in self.client.get(url).data['questions']],
            [[1, 0], [0, 1]],
        )

    def test_refuses_incomplete_duplicate_or_foreign_answers(self):
        url = f"/api/surveys/{self.publish().data['id']}/"
        other = self.client.get(f"/api/surveys/{self.publish().data['id']}/").data['questions']
        first, second = [[c['id'] for c in q['choices']] for q in self.client.get(url).data['questions']]
        foreign = other[0]['choices'][0]['id']
        for choice_ids in (
            [], [first[0]], first, [first[0], first[0]], [first[0], foreign],
            [first[0], second[0], second[1]], [first[0], second[0], foreign],
        ):
            with self.subTest(choice_ids=choice_ids):
                response = self.client.post(
                    url + 'vote/', {'choice_ids': choice_ids, 'voter_token': str(uuid4())}, format='json'
                )
                self.assertEqual(response.status_code, 400)
        self.assertFalse(Ballot.objects.exists())
        self.assertFalse(Choice.objects.filter(votes__gt=0).exists())

    def test_only_staff_can_delete_surveys(self):
        url = f"/api/surveys/{self.publish().data['id']}/"
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.client.force_authenticate(get_user_model().objects.create_user(username='staff', is_staff=True))
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(Question.objects.exists())


@override_settings(TRUST_VERCEL_CLIENT_IP=False)
class PublicSubmissionLimitTests(APITestCase):
    creation = {'title': 'Planning', 'questions': [{'question_text': 'Pick one', 'options': ['Yes', 'No']}]}
    legacy_creation = {'question_text': 'Pick one', 'options': ['Yes', 'No']}

    @patch.object(SurveyCreationThrottle, 'limit', 2)
    def test_creation_routes_share_the_budget_and_an_expired_window_resets(self):
        self.assertEqual(self.client.post('/api/surveys/', self.creation, format='json').status_code, 201)
        self.assertEqual(
            self.client.post('/api/questions/create-survey/', self.legacy_creation, format='json').status_code, 201
        )
        response = self.client.post('/api/surveys/', self.creation, format='json', HTTP_ORIGIN='http://localhost:3000')

        self.assertEqual(response.status_code, 429)
        self.assertGreater(int(response.headers['Retry-After']), 0)
        self.assertIn('retry-after', response.headers['Access-Control-Expose-Headers'].lower())
        self.assertEqual(Survey.objects.count(), 2)
        self.assertEqual(self.client.get('/api/surveys/').status_code, 200)

        RateLimitBucket.objects.update(expires_at=timezone.now())
        self.assertEqual(self.client.post('/api/surveys/', self.creation, format='json').status_code, 201)

    @patch.object(SurveyVoteThrottle, 'limit', 2)
    def test_guest_voting_shares_the_budget_across_survey_and_question_routes(self):
        question = add_question('Pick one')
        choice = Choice.objects.create(question=question, choice_text='Yes')
        survey_vote = f'/api/surveys/{question.survey_id}/vote/'
        legacy_vote = f'/api/questions/{question.pk}/vote/'
        self.assertEqual(self.client.post(
            survey_vote, {'choice_ids': [choice.pk], 'voter_token': str(uuid4())}, format='json'
        ).status_code, 201)
        self.assertEqual(self.client.post(
            legacy_vote, {'choice_id': choice.pk, 'voter_token': str(uuid4())}, format='json'
        ).status_code, 201)
        response = self.client.post(
            survey_vote, {'choice_ids': [choice.pk], 'voter_token': str(uuid4())}, format='json'
        )

        self.assertEqual(response.status_code, 429)
        self.assertGreater(int(response.headers['Retry-After']), 0)
        choice.refresh_from_db()
        self.assertEqual(choice.votes, 2)
        self.assertEqual(self.client.get(f'/api/surveys/{question.survey_id}/').status_code, 200)
        self.assertEqual(self.client.post('/api/surveys/', self.creation, format='json').status_code, 201)

    @patch.object(SurveyCreationThrottle, 'limit', 1)
    def test_forwarded_client_headers_are_used_only_when_vercel_is_trusted(self):
        def post(client, other):
            return self.client.post(
                '/api/surveys/', self.creation, format='json',
                HTTP_X_VERCEL_FORWARDED_FOR=client, HTTP_X_FORWARDED_FOR=other,
            )

        self.assertEqual(post('192.0.2.1', '192.0.2.2').status_code, 201)
        self.assertEqual(post('192.0.2.3', '192.0.2.4').status_code, 429)

        with override_settings(TRUST_VERCEL_CLIENT_IP=True):
            self.assertEqual(post('2001:db8:1::1', '192.0.2.5').status_code, 201)
            self.assertEqual(post('2001:db8:1::2', '192.0.2.6').status_code, 429)
            self.assertEqual(post('2001:db8:2::1', '192.0.2.5').status_code, 201)


class SurveyMigrationTests(TransactionTestCase):
    def test_existing_questions_become_surveys_with_the_same_id(self):
        executor = MigrationExecutor(connection)
        latest = executor.loader.graph.leaf_nodes('polls')
        self.addCleanup(lambda: MigrationExecutor(connection).migrate(latest))
        executor.migrate([('polls', '0003_ballot')])
        old_apps = executor.loader.project_state([('polls', '0003_ballot')]).apps
        OldQuestion = old_apps.get_model('polls', 'Question')
        old = OldQuestion.objects.create(id=41, question_text='Existing survey')
        choice = old_apps.get_model('polls', 'Choice').objects.create(question=old, choice_text='Yes', votes=7)

        MigrationExecutor(connection).migrate(latest)

        survey = Survey.objects.get(pk=41)
        self.assertEqual((survey.title, survey.pub_date), ('Existing survey', old.pub_date))
        self.assertEqual(Question.objects.get(pk=41).survey_id, 41)
        self.assertEqual(Choice.objects.get(pk=choice.pk).votes, 7)
        # New surveys must not collide with the copied ids.
        self.assertGreater(Survey.objects.create(title='New').pk, 41)
