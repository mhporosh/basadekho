"""Scheduled jobs over HTTP, so no background worker is needed.

An outside scheduler (cron-job.org, GitHub Actions) calls
    POST /api/cron/<job>/   with header   X-Cron-Secret: <CRON_SECRET>
and the job runs right there. With no CRON_SECRET set the URL refuses everything.
"""
import hmac

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST


def _jobs():
    from billing.tasks import generate_monthly_bills, send_bill_reminders

    return {"monthly-bills": generate_monthly_bills, "bill-reminders": send_bill_reminders}


@csrf_exempt
@require_POST
def run_job(request, job):
    secret = settings.CRON_SECRET
    given = request.headers.get("X-Cron-Secret", "")
    if not secret or not hmac.compare_digest(given.encode(), secret.encode()):
        return JsonResponse({"detail": "forbidden"}, status=403)
    fn = _jobs().get(job)
    if fn is None:
        return JsonResponse({"detail": "unknown job"}, status=404)
    return JsonResponse({"job": job, "result": fn()})


@require_GET
def health(request):
    """For Render's health check and an optional keep-awake ping. Touches no database."""
    return JsonResponse({"ok": True})
