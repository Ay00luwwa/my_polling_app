from django.db import models
from django.utils.timezone import now

class Survey(models.Model):
    title = models.CharField(max_length=200)
    pub_date = models.DateTimeField('date published', default=now)

    def __str__(self):
        return self.title


class Question(models.Model):
    survey = models.ForeignKey(Survey, on_delete=models.CASCADE, related_name='questions')
    question_text = models.CharField(max_length=200)
    pub_date = models.DateTimeField('date published', default=now)

    def __str__(self):
        return self.question_text

class Choice(models.Model):
    question = models.ForeignKey(Question, on_delete=models.CASCADE)
    choice_text = models.CharField(max_length=200)
    votes = models.IntegerField(default=0)

    def __str__(self):
        return self.choice_text


class Ballot(models.Model):
    question = models.ForeignKey(Question, on_delete=models.CASCADE)
    choice = models.ForeignKey(Choice, on_delete=models.CASCADE)
    voter_token = models.UUIDField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['question', 'voter_token'], name='one_ballot_per_survey_token'),
        ]


class RateLimitBucket(models.Model):
    scope = models.CharField(max_length=16)
    client_key = models.CharField(max_length=64)
    hits = models.PositiveIntegerField(default=0)
    expires_at = models.DateTimeField(db_index=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['scope', 'client_key'], name='unique_rate_limit_bucket'),
        ]
