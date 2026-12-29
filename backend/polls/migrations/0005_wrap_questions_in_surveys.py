from django.core.management.color import no_style
from django.db import migrations
from django.db.models import F


def wrap_questions(apps, schema_editor):
    """Give each question its own survey with the same id, so shared links keep working."""
    Question = apps.get_model('polls', 'Question')
    Survey = apps.get_model('polls', 'Survey')
    connection = schema_editor.connection
    questions = Question.objects.using(connection.alias).filter(survey=None)

    Survey.objects.using(connection.alias).bulk_create([
        Survey(id=question.pk, title=question.question_text, pub_date=question.pub_date)
        for question in questions
    ], batch_size=500)
    questions.update(survey_id=F('id'))

    # PostgreSQL sequences do not notice explicitly assigned ids.
    with connection.cursor() as cursor:
        for sql in connection.ops.sequence_reset_sql(no_style(), [Survey]):
            cursor.execute(sql)


class Migration(migrations.Migration):

    dependencies = [
        ('polls', '0004_survey'),
    ]

    operations = [
        migrations.RunPython(wrap_questions, migrations.RunPython.noop),
    ]
