# Bundled Glaud processing sources

This directory belongs to the AG application. It replaces the deployment's
dependency on a separate personal-website repository. The 27 files under
`app/` and `tests/` were transferred unchanged from the tested worker baseline
`db2c86838503d118` (historical source commit
`bf3e7fbf6f26a35f8359281cd0f4b43903c7c961`). It contains code, prompts and
fixtures, with no live account records, recordings or credentials.

Use only the parent directory's signed `adapter.py` and AG systemd units.
AG owns browser login, membership, preferences and its Vue interface. The
compatibility modules and static fixtures retain their historical APIs for
regression coverage; do not start their legacy HTTP server or Telegram poller.
The private AG adapter does not expose those login or static-page routes.

On Linux, from `deploy/glaud`:

```sh
export PYTHONPATH=worker/app:worker/tests:.
python3 -B -m unittest discover -s worker/tests
python3 -B test_adapter.py -v
```

Both suites use temporary data and fixture processing by default. The separate
real-GPU option is documented in the parent runbook.
