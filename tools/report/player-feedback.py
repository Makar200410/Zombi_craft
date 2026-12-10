"""Summarize open player ratings for the next development task."""
import json
import os
import re
import subprocess
from collections import Counter
from datetime import datetime
from pathlib import Path

RATING = re.compile(r'^### Как вам игра\?\s*\n([1-5])\s*$', re.MULTILINE)


def rating(issue):
    if 'pull_request' in issue:
        return None
    match = RATING.search(issue.get('body') or '')
    return int(match.group(1)) if match else None


def summarize(issues, repository):
    ratings = []
    for issue in issues:
        value = rating(issue)
        if value is not None:
            ratings.append((value, issue['number']))
    if not ratings:
        submission = json.loads(github('repos/lappemic/awesome-ai-built-games/issues/234'))
        state = {'open': 'открыта', 'closed': 'закрыта'}[submission['state']]
        return ('## Первые игроки\n\nОткрытых отзывов с оценкой пока нет.\n\n'
                f"Заявка в каталог [{submission['number']}]({submission['html_url']}) {state}. "
                f"Комментариев: {submission['comments']}. Последнее изменение: {submission['updated_at']}.\n"
                "Обновлённое задание Windows продолжает доработку игры из списка задач. Ход работы виден в Status.cmd на компьютере владельца.\n")
    counts = Counter(value for value, _ in ratings)
    lines = ['## Отзывы игроков', '',
             f'Открытых отзывов с оценкой: {len(ratings)}.',
             'Распределение: ' + ', '.join(f'{n}★ — {counts[n]}' for n in range(1, 6)) + '.',
             '', 'Отзывы для разбора, начиная с низких оценок:', '']
    for value, number in sorted(ratings)[:20]:
        lines.append(f'- {value}★ · [Отзыв #{number}](https://github.com/{repository}/issues/{number})')
    return '\n'.join(lines) + '\n'


def github(path, *args):
    return subprocess.check_output(['gh', 'api', *args, path], text=True)


def main():
    repo = os.environ['GITHUB_REPOSITORY']
    if os.getenv('GITHUB_EVENT_NAME') == 'schedule':
        run = json.loads(github(f'repos/{repo}/actions/runs/{os.environ["GITHUB_RUN_ID"]}'))
        # UTC-hour slots keep the five-hour interval across midnight.
        hour = int(datetime.fromisoformat(run['created_at'].replace('Z', '+00:00')).timestamp()) // 3600
        if hour % 5:
            print('Между пятичасовыми проверками.')
            return
    entries = github(f'repos/{repo}/issues?state=open&per_page=100', '--paginate', '--jq', '.[] | @json')
    report = summarize((json.loads(row) for row in entries.splitlines() if row), repo)
    print(report)
    if summary := os.getenv('GITHUB_STEP_SUMMARY'):
        with Path(summary).open('a') as output:
            output.write(report)


if __name__ == '__main__':
    main()
