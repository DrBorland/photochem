# backend/photochem_backend/core/tests_docker_env.py
"""Согласованность переменных окружения: код ↔ docker-compose ↔ .env.example.

Контейнер получает только то, что перечислено в ``environment:`` сервисов
(якорь ``x-app-env`` в docker/docker-compose.yaml). Переменная, которую
читает код, но которой там нет, при развёртывании через compose молча
игнорируется — именно так однажды не доехали ``REGISTRATION_ENABLED`` и
``EMAIL_VERIFICATION_*``.
"""
import re
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase

REPO_ROOT = Path(settings.BASE_DIR).parent
COMPOSE = REPO_ROOT / 'docker' / 'docker-compose.yaml'
DOCKERFILE = REPO_ROOT / 'docker' / 'Dockerfile'
ENV_EXAMPLE = REPO_ROOT / 'docker' / '.env.example'

# Переменные не из .env: DJANGO_SETTINGS_MODULE выставляет manage.py.
NOT_FROM_ENV = {'DJANGO_SETTINGS_MODULE'}

SKIP_DIRS = {
    'venv', '.venv', '__pycache__', 'migrations', 'node_modules', '.git',
    'locale', 'statics', 'media', '.vscode',
}
SKIP_FILE = re.compile(r'^(tests?\.py|tests?_.*\.py|test_.*\.py)$', re.IGNORECASE)

ENV_CALL = re.compile(
    r'(?:os\.(?:getenv|environ\.get)|env_bool|env_int|env_list)\('
    r'\s*[\'"]([A-Z][A-Z0-9_]+)[\'"]'
)
ENV_ITEM = re.compile(r'os\.environ\[\s*[\'"]([A-Z][A-Z0-9_]+)[\'"]')


def read_app_env_names():
    """Имена переменных окружения, которые читает код backend."""
    names = set()
    for path in Path(settings.BASE_DIR).rglob('*.py'):
        if {part.lower() for part in path.parts} & SKIP_DIRS:
            continue
        if SKIP_FILE.match(path.name):
            continue
        text = path.read_text(encoding='utf-8')
        names.update(ENV_CALL.findall(text))
        names.update(ENV_ITEM.findall(text))
    return names - NOT_FROM_ENV


def compose_app_env_keys():
    """Ключи якоря x-app-env — то, что реально попадает в контейнер."""
    text = COMPOSE.read_text(encoding='utf-8')
    block = text.split('x-app-env: &app-env', 1)[1].split('x-app-build:', 1)[0]
    keys = set()
    for line in block.splitlines():
        match = re.match(r'\s{2}([A-Z][A-Z0-9_]*):', line)
        if match:
            keys.add(match.group(1))
    return keys


def compose_build_arg_keys():
    """Ключи args якоря x-app-build — build-аргументы ``docker compose build``."""
    text = COMPOSE.read_text(encoding='utf-8')
    block = text.split('x-app-build: &app-build', 1)[1].split('services:', 1)[0]
    keys = set()
    for line in block.splitlines():
        match = re.match(r'\s{4}([A-Za-z_][A-Za-z0-9_]*):', line)
        if match:
            keys.add(match.group(1))
    return keys


def dockerfile_arg_names():
    """ARG, объявленные в docker/Dockerfile."""
    text = DOCKERFILE.read_text(encoding='utf-8')
    return set(re.findall(r'(?m)^\s*ARG\s+([A-Za-z_][A-Za-z0-9_]*)', text))


def env_example_keys():
    """Переменные из docker/.env.example (включая закомментированные)."""
    text = ENV_EXAMPLE.read_text(encoding='utf-8')
    return set(re.findall(r'(?m)^\s*#?\s*([A-Za-z_][A-Za-z0-9_]*)\s*=', text))


class DockerEnvParityTests(SimpleTestCase):
    def setUp(self):
        if not COMPOSE.exists():
            self.skipTest(
                'docker/docker-compose.yaml недоступен (например, внутри образа)'
            )

    def test_compose_passes_every_env_read_by_code(self):
        missing = read_app_env_names() - compose_app_env_keys()

        self.assertEqual(
            missing,
            set(),
            'Добавьте переменные в x-app-env (docker/docker-compose.yaml)',
        )

    def test_env_example_documents_every_env_read_by_code(self):
        missing = read_app_env_names() - env_example_keys()

        self.assertEqual(
            missing,
            set(),
            'Опишите переменные в docker/.env.example',
        )

    def test_compose_build_args_are_declared_in_dockerfile(self):
        if not DOCKERFILE.exists():
            self.skipTest('docker/Dockerfile недоступен (например, внутри образа)')
        build_args = compose_build_arg_keys()
        self.assertTrue(
            build_args,
            'Не найдены args в x-app-build (проверьте формат docker-compose.yaml)',
        )
        missing = build_args - dockerfile_arg_names()

        self.assertEqual(
            missing,
            set(),
            'Объявите ARG в docker/Dockerfile для build-аргументов x-app-build',
        )
