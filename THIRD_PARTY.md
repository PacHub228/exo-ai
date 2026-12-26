# Компоненты «ЭХО»

В проекте используется Three.js r170. Его код и [лицензия MIT](web/vendor/THREE-LICENSE.txt) находятся в папке `web/vendor`.

Для Windows-сборки используются следующие проекты.

- [CPython](https://www.python.org/psf/license/), [NumPy](https://numpy.org/), [PyAudioWPatch](https://github.com/s0d3s/PyAudioWPatch) и [PyWinRT](https://github.com/pywinrt/pywinrt).
- [Vosk API](https://github.com/alphacep/vosk-api) и модель [vosk-model-small-ru-0.22](https://alphacephei.com/vosk/models). Лицензия [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0).
- Неофициальная библиотека [yandex-music 3.3.1](https://pypi.org/project/yandex-music/3.3.1/), автор Ilya (Marshal). [Исходники библиотеки](https://github.com/MarshalX/yandex-music-api) распространяются по LGPLv3. Версия задаётся в `requirements.txt`. Для сборки со своей версией установи её в виртуальном окружении и повтори запуск `tools/build.py`.
- Для сборки используется [PyInstaller](https://pyinstaller.org/).

При сборке файл `THIRD-PARTY-NOTICES.txt` включает эти сведения и тексты лицензий из установленных пакетов. Тексты песен и музыка в дистрибутив не входят. «ЭХО» — независимый проект PacHub228.
