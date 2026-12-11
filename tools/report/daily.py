"""Daily public-site checks. A release count belongs to one uploaded file."""
import json
import os
import re
import subprocess
from datetime import datetime, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urljoin
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

REPO = 'Makar200410/Zombi_craft'
SITE = 'https://makar200410.github.io/Zombi_craft/'
ASSETS = {'Android': ('apk-latest', 'ZombiCraft.apk'),
          'Windows': ('win-latest', 'ZombiCraft-Setup.exe')}


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = set()
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'a' and attrs.get('href'):
            self.links.add(urljoin(SITE, attrs['href']))
        if tag == 'script' and attrs.get('src') and attrs.get('type') == 'module':
            self.scripts.append(urljoin(SITE, attrs['src']))


def fetch(url, headers=None):
    with urlopen(Request(url, headers=headers or {}), timeout=25) as response:
        return response.read()


def check_site(expected):
    for path in ('', 'play.html'):
        page = Page()
        page.feed(fetch(SITE + path).decode())
        if not path and not expected.issubset(page.links):
            raise ValueError('на главной отсутствует ссылка на игру или один из файлов')
        if not page.scripts:
            raise ValueError('отсутствует модуль приложения')
        for script in page.scripts:
            if not script.startswith(SITE) or fetch(script).lstrip().startswith(b'<'):
                raise ValueError('ошибка загрузки JavaScript')


def api(path):
    return json.loads(subprocess.check_output(['gh', 'api', f'repos/{REPO}/{path}'], text=True))


def report():
    today = datetime.now(ZoneInfo('Asia/Novosibirsk')).date()
    yesterday = str(today - timedelta(days=1))
    lines = [f'## Проверка за {today}', '']
    issues = []
    problems = []
    expected = {urljoin(SITE, 'play.html')}
    for platform, (tag, filename) in ASSETS.items():
        url = f'https://github.com/{REPO}/releases/download/{tag}/{filename}'
        expected.add(url)
        try:
            assets = api(f'releases/tags/{tag}')['assets']
            file = next((a for a in assets if a['browser_download_url'] == url and
                         a['size'] > 0 and a['state'] == 'uploaded'), None)
            if not file:
                raise ValueError('нет опубликованного файла')
            lines.append(f"- {platform}: {file['download_count']} скачиваний файла с момента его загрузки ({file['created_at'][:10]}).")
        except (subprocess.CalledProcessError, ValueError, KeyError):
            problems.append(platform)
            issues.append(f'Проверить релиз {platform} и восстановить файл {filename}.')
    try:
        check_site(expected)
        lines.append('- Сайт, вход в игру и их JS-модули доступны.')
    except (OSError, ValueError) as error:
        problems.append('Pages')
        lines.append(f'- Проверка сайта не прошла: {error}.')
        issues.append('Проверить доступность GitHub Pages и последний запуск deploy.yml.')

    counter = os.getenv('METRIKA_COUNTER_ID', '')
    token = os.getenv('METRIKA_READ_TOKEN')
    if counter.isdecimal() and token:
        query = urlencode({'ids': counter, 'metrics': 'ym:s:users,ym:s:visits,ym:s:pageviews',
                           'date1': yesterday, 'date2': yesterday, 'accuracy': 'full'})
        try:
            data = json.loads(fetch('https://api-metrika.yandex.net/stat/v1/data?' + query,
                                    {'Authorization': 'OAuth ' + token}))
            visitors, visits, views = map(int, data['totals'])
            lines.append(f'- Метрика за {yesterday} (часовой пояс счётчика): посетителей с согласием {visitors}, визитов {visits}, просмотров {views}.')
            if not visitors:
                issues.append('Проверить получение тестового события в Метрике и источник переходов последней публикации.')
        except (HTTPError, URLError, TimeoutError, ValueError, KeyError) as error:
            if isinstance(error, HTTPError):
                kind = ''
                try:
                    body = json.loads(error.read(8192))
                    kind = body.get('errors', [{}])[0].get('error_type', '')
                except (ValueError, AttributeError, IndexError, TypeError):
                    pass
                label = kind if isinstance(kind, str) and re.fullmatch(r'[a-z_]{1,50}', kind) else 'unavailable'
                print(f'::notice title=Metrika diagnostic::HTTP {error.code}, error type {label}')
            else:
                print(f'::notice title=Metrika diagnostic::{type(error).__name__}')
            problems.append('Метрика')
            lines.append('- Данные о визитах недоступны. Проверьте доступ на чтение к счётчику.')
            issues.append('Восстановить чтение статистики перед оценкой посещаемости.')
    else:
        lines.append('- Данные о посетителях пока недоступны: счётчик или доступ к его отчётам не настроен.')

    lines += ['', '### Ближайшая работа']
    lines.extend('- ' + item for item in (issues or ['Проверить путь от главной до первой партии на телефоне и ПК по отзывам игроков.']))
    return '\n'.join(lines) + '\n', problems


if __name__ == '__main__':
    result, problems = report()
    print(result)
    print('::notice title=Live checks::' + (', '.join(problems) if problems else 'all passed'))
    for line in result.splitlines():
        if line.startswith(('- Метрика за ', '- Данные о визитах', '- Данные о посетителях')):
            print('::notice title=Metrika report::' + line[2:])
    if output := os.getenv('GITHUB_STEP_SUMMARY'):
        with Path(output).open('a') as summary:
            summary.write(result)
    if output := os.getenv('GITHUB_OUTPUT'):
        with Path(output).open('a') as outputs:
            outputs.write('healthy=' + ('false' if problems else 'true') + '\n')
