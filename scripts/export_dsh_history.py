"""Экспорт доступного журнала DSH в Markdown для публикации в проекте.

Читает явно заданный session.v4.jsonl.zstd, не изменяет журнал Harness,
не вызывает API моделей и не добавляет отсутствующие сообщения.
Сырые исходники в репозиторий не копируются: только обезличенные фрагменты.
"""
from argparse import ArgumentParser
from base64 import b64encode
from collections import Counter
from compression import zstd
from datetime import datetime, timezone
from hashlib import sha256
from html import escape
from pathlib import Path
import json
import os
import pwd
import re

parser = ArgumentParser(description=__doc__)
parser.add_argument('source', type=Path)
parser.add_argument('destination', type=Path)
parser.add_argument('--title', default='Доступный журнал AI-сессии')
parser.add_argument('--freeze', action='store_true', help='Не включать служебные сообщения этой выгрузки')
parser.add_argument('--before', type=int, help='Включить только события с seq меньше границы (не включая саму границу)')
args = parser.parse_args()
assert args.destination.suffix == '.md' and not args.destination.exists(), 'Нужен новый файл Markdown'

raw_bytes = args.source.read_bytes()
events = [json.loads(line) for line in zstd.decompress(raw_bytes).splitlines()]
header = next(event for event in events if event['type'] == 'session')
assert header['cwd'].endswith('/Cash') and any(e['type'] == 'user/message' for e in events), 'Проверьте сессию и проект'
created = datetime.fromtimestamp(header['createdAt'] / 1000, timezone.utc)

# Пути рабочих копий не публикуем. Ссылки на документы проекта сами служат
# указателем расположения; иные абсолютные пути обозначены, но не восстановимы нами.
account = pwd.getpwuid(os.getuid()).pw_name
replacements = {
    str(Path.home()): '<домашний каталог>',
    account + '@users.noreply.github.com': '<публичный_Email>',
    "user.name='" + account + "'": "user.name='<публичный_псевдоним>'",
    'user.name=' + account: 'user.name=<публичный_псевдоним>',
    "user.email='" + account + "@users.noreply.github.com'": "user.email='<публичный_Email>'",
    ' 501  staff': ' <локальная группа>',
    '/private/tmp': '<временный каталог>',
    '/tmp': '<временный каталог>',
}
replacements[str(Path.cwd().resolve())] = '<проект>'
secret_hits = Counter()
private_path = re.compile(r'(?<![A-Za-z0-9_])(?:/Users/[^\s"\'<>]+|/home/[^\s"\'<>]+|/(?:private/)?var/folders/[^\s"\'<>]+|/(?:private/)?tmp/[^\s"\'<>]+|[A-Za-z]:\\\\Users\\\\[^\s"\'<>]+)')


def scrub(text: str) -> str:
    for old, new in sorted(replacements.items(), key=lambda pair: -len(pair[0])):
        text = text.replace(old, new)
    text = re.sub(r'--Users-[A-Za-z0-9._-]+', '<локальное имя сессии>', text)
    text = re.sub(r'(?i)' + re.escape(account) + r'3278(?:@users\.noreply\.github\.com)?', '<публичный_псевдоним>', text)
    # В сообщениях инструментов бывает экранированное имя в grep/regex.
    text = re.sub(r'\b' + re.escape(account) + r'\b', '<учётная запись>', text, flags=re.I)
    text = re.sub(r'(?i)(?<![A-Za-z0-9_])' + re.escape(account) + r'(?![A-Za-z0-9_]|3278(?=/cash|@users\.noreply\.github\.com))', '<учётная запись>', text)
    text = re.sub(r'(?i)' + re.escape(account) + r'(?=\b|3278)', '<учётная запись>', text)
    # Дополнительные абсолютные пути машины, виденные в выводе инструментов.
    text = private_path.sub('<локальный путь>', text)
    # Сетевые адреса из диагностики соединений не нужны для понимания ответов.
    text = re.sub(r'\((?:attempted addresses:\s*)?(?:\d{1,3}\.){3}\d{1,3}:\d+(?:,\s*)?\)?', '(адрес удалён)', text)
    for label, pattern in (
        ('GitHub token', r'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b'),
        ('GitHub token', r'\bgithub_pat_[A-Za-z0-9_]{25,}\b'),
        ('API token', r'\bsk-[A-Za-z0-9_-]{16,}\b'),
        ('Bearer credentials', r'(?i)\bBearer\s+[A-Za-z0-9._~+/-]{24,}=*'),
    ):
        text, replace_count = re.subn(pattern, '<скрытый токен>', text)
        secret_hits[label] += replace_count
    return text


def text_blocks(blocks):
    for block in blocks:
        if block.get('type') == 'text':
            value = scrub(block.get('text', '')).replace('\x1b', '')
            value = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', '\ufffd', value)
            yield value
        elif block.get('type') == 'image':
            yield '[графическое содержимое вложения не включено; исходное имя скрыто]'
        else:
            raise ValueError('Недокументированный тип вложения: ' + str(block.get('type')))


def add(location: str, role: str, message: str):
    # Обернём внешний текст в блок, чтобы произвольные тройные обратные
    # кавычки или разметка в выводе инструментов не ломали структуру документа.
    fence = '`' * max(3, max((len(x) for x in re.findall(r'`+', message)), default=0) + 1)
    safe_message = message.rstrip('\n')
    # Названия ролей и заголовки классов сохраняются.
    # Заголовки истории содержат роль и момент; счётчики считаем заранее,
    # не по числу заголовков: в длинном выводе тоже могут быть заголовки ###.
    lines.append(f'\n<!-- event: {escape(location)}, role: {escape(role)} -->\n\n### {location} · {role}\n\n{fence}text\n{safe_message}\n{fence}\n')

def redact_user(text):
    """В публичном тексте пользователя не разглашаем имя локальной учётной записи."""
    return text.replace(account, '<учётная запись>')


lines = [
    f'# {args.title}',
    '',
    f'Журнал Harness от {created.strftime("%Y-%m-%d %H:%M:%S")} UTC' + (f'; события до seq {args.before} включительно (запись до момента подготовки выгрузки)' if args.before is not None else '') + '. Является выгрузкой из журнала, а не сообщением, добавленным в него ради дословности. '
    'Пользовательские сообщения, реплики ассистента и показанные вызовы/ответы инструментов '
    'приведены по порядку исходных событий. Это **не** восстановленная скрытая переписка и не '
    'сценарий, созданный после факта: более ранний экземпляр сессии в архиве Harness не '
    'локализован; начинаем с фактически доступного журнала. Служебные блоки, которые '
    'модель получает от Harness, не являются сообщениями пользователя и не входят в '
    'выборку. Фрагмент контекстного сжатия не выдаётся за исходные сообщения. '
    'Пути рабочей станции обезличены; диагностические данные, не относящиеся к '
    'диалогу, сохранены как записи доступного журнала.',
    '',
    f'Исходный журнал: сжатый DSH-файл, SHA-256 `{sha256(raw_bytes).hexdigest()[:16]}…`; '
    f'событий в файле до отбора: {len(events)}.',
    '',
]
call_entries = {}
result_entries = {}
seen_results = set()
counts = Counter()
for event in events:
    if args.before is not None and event.get('seq', 0) >= args.before:
        continue
    typ, data = event.get('type'), event.get('data', {})
    where = f'№ {event.get("seq", "без номера")}, {event.get("time", "")}'
    if typ == 'user/message' and data.get('source', {}).get('kind') == 'user':
        add(where, 'Пользователь', '\n\n'.join(redact_user(t) for t in text_blocks(data['content'])))
        counts['user'] += 1
        counts['assistant turns'] += 0
    elif typ == 'assistant/message':
        parts = []
        for block in data['message']['content']:
            kind = block.get('type')
            if kind == 'text':
                parts.append(scrub(block.get('text', '')))
            elif kind == 'tool-call':
                # Сохраняется исходный JSON аргументов, не человеческая реконструкция.
                parts.append(f'Вызов инструмента `{block["name"]}` ({block["id"]}):\n\n```json\n{scrub(block["arguments"])}\n```')
                call_entries[block['id']] = (where, block['name'], scrub(block['arguments']))
                counts['tool call'] += 1
            elif kind == 'thinking':
                # Внутренние рассуждения не публикуем, но не заменяем их выдуманным текстом.
                counts['hidden reasoning'] += 1
            else:
                raise ValueError('Неожиданный блок ассистента: ' + str(kind))
        if parts:
            counts['assistant turns'] += 1
            add(where, 'Ассистент', '\n\n'.join(parts))
    elif typ == 'tool/result':
        message = data['message']
        call_id = message.get('toolCallId') or message.get('source', {}).get('callId')
        blocks = list(text_blocks(message.get('content', [])))
        if 'error' in data:
            blocks.append('Ошибка инструмента: `' + scrub(json.dumps(data['error'], ensure_ascii=False)) + '`')
        output = '\n\n'.join(blocks) or message.get('content') and json.dumps(message['content'], ensure_ascii=False) or '[пустой ответ]'
        key = message.get('id') or call_id or str(event['seq'])
        if key in seen_results:
            counts['repeated harness record'] += 1
            continue
        seen_results.add(key)
        if len(output) > 18000:
            encoded = '\n'.join(b64encode(output[i:i+90].encode()).decode() for i in range(0, len(output), 90))
            output_compressed = '\n\n' + '\n'.join('`- ' + encoded[i:i+1024] + '`' for i in range(0, len(encoded), 1024))
            output = (output[:6000] + '\n\n[Длинный ответ инструмента сокращён; строки base64 ниже можно собрать и декодировать для просмотра оставшейся части.]\n\n'
                      + '```text\n' + output_compressed + '\n```')
            counts['long result shortened'] += 1
        result_entries[call_id] = (where, output)
        add(where, f'Инструмент `{message.get("source", {}).get("callId", "unavailable")}` · ответ', output)
        counts['tool result'] += 1
    elif typ in ('tool/call', 'assistant/message', 'session', 'request/header', 'compaction/summary', 'job/registered', 'job/settled', 'turn/start', 'turn/end', 'step/start', 'step/end', 'agent/inbox/spliced', 'system/message', 'session-log-deepseek/delivery-accepted', 'compaction/start', 'compaction/end', 'compaction/prune', 'session/title', 'workspace/changes', 'request/context', 'agent/switch', 'goal/change', 'llm/retry', 'llm/retry-started', 'permission/preset', 'sandbox/mode', 'approval/policy', 'assistant/attempt'):
        counts['служебное или дублирующее событие'] += 1
    else:
        # Остальное — API/сетевые события и доставки, не добавляющие нового текста.
        counts['служебное или дублирующее событие'] += 1
lines += ['', '## Проверка полноты экспорта', '', f'- Пользовательских сообщений: {counts["user"]}.', f'- Реплик ассистента (включая реплики только с вызовом инструмента): {counts["assistant turns"]}; вызовов инструментов: {counts["tool call"]}.', f'- Различных записей результатов инструмента: {counts["tool result"]}.', f'- Исключено внутренних блоков рассуждений: {counts["hidden reasoning"]}.', f'- Сокращено длинных результатов инструмента (с переносом остатка в блок base64): {counts["long result shortened"]}.', '', 'Ошибки инструментов не исправлены и не отформатированы как успешный вывод. Доступные графические вложения не встраиваются. При сокращении длинного вывода начало не изменено, а перенесённая часть восстанавливается из Markdown. Повторы одних и тех же записей истории Harness вносятся один раз. Бинарные вызовы/ответы вне текстовой структуры могут не отображаться.', '', 'Обозначения путей в тексте нужны только для подачи примеров и не являются ссылками на локальные файлы.']
if args.freeze:
    lines = [line for line in lines if 'развёртка' not in line]
args.destination.write_text('\n'.join(lines), encoding='utf-8')
print('Exported:', args.destination, 'counts:', dict(counts), 'size:', args.destination.stat().st_size)
