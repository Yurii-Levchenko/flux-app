"""Спільні налаштування тестів: тестовий режим і тимчасова база, щоб не чіпати локальний flux.db."""
import os
import tempfile

os.environ["MOCK_MODE"] = "true"
os.environ["DATABASE_PATH"] = os.path.join(tempfile.mkdtemp(), "test.db")
