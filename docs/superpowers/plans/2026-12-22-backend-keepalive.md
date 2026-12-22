# Backend Keep-Alive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the existing Render backend active by scheduling a free external HTTP GET every ten minutes.

**Architecture:** cron-job.org requests the deployed FastAPI root endpoint. The existing `GET /` returns `{"status":"ok"}` without querying Supabase. Scheduling runs externally, so it continues when the developer's computer is asleep.

**Tech Stack:** cron-job.org REST API; existing FastAPI backend on Render.

**Spec:** User request in this conversation: "Plan this cron job out, then do it", following agreement to a free ten-minute keep-alive for one Render backend.

## Global Constraints

- Use the existing free hosting setup; do not purchase Render compute or cron services.
- Request only the production backend's HTTPS root URL, every ten minutes, every day.
- Do not expose or commit account credentials. Read the cron-job.org API key from a local secret or environment variable; never include it in the job payload.
- No changes to backend routes, database access, or frontend behavior are needed.
- Creating the job requires the actual production URL and authenticated cron-job.org access. A local configuration file alone is not an active schedule.

## Review Focus

- Wrong or local URL: verify the supplied public HTTPS endpoint returns HTTP 200 and `{"status":"ok"}` before scheduling.
- Cold startup: allow up to 90 seconds for the initial direct health check; distinguish a timeout from a working health response.
- Duplicate job: list existing jobs first; reuse an already matching configuration rather than create a duplicate. An incomplete job listing must not be treated as proof no job exists.
- Inactive or incorrect schedule: read the created job back and confirm enabled status, GET method, minutes `[0,10,20,30,40,50]`, wildcard hours/days/months, and a future execution time.
- Missing or invalid credentials: report the blocker without claiming activation, logging credentials, or silently switching to a paid or laptop-dependent scheduler.

## Task 1: Prepare and validate the job configuration

**Files:**
- Create: `docs/superpowers/plans/2026-12-22-backend-keepalive.job.json`.
- Reference: `backend/main.py:86` (existing root health response).

**Interfaces:**
- Consumes: User-provided production backend URL and cron-job.org API access.
- Produces: JSON request body for `PUT https://api.cron-job.org/jobs`; `job.url` must be filled before submission.

- [x] Verify the current cron-job.org API documentation through Context7 and the official documentation.
- [x] Confirm the existing backend health route does not access Supabase.
- [x] Prepare GET method `0`, enabled status, ten-minute schedule, America/Chicago timezone, no expiration, and response history.
- [x] Validate the JSON fields and daily request count (144).

## Task 2: Activate and verify the external schedule

**Files:**
- Modify: `docs/superpowers/plans/2026-12-22-backend-keepalive.job.json` (fill the confirmed public URL).
- Modify: this plan (record verification and job ID).

**Interfaces:**
- Consumes: Validated payload, confirmed production URL, and a cron-job.org API key held outside tracked files.
- Produces: One enabled external job and recorded verification evidence.

- [ ] Obtain the production backend URL and authenticated cron-job.org access.
- [ ] Request `GET <backend-origin>/` and verify HTTP 200 plus `{"status":"ok"}`.
- [ ] Request `GET https://api.cron-job.org/jobs`; check for a matching existing job before creating one. Do not modify unrelated jobs.
- [ ] Fill `job.url` and create via `PUT /jobs`, or reuse the matching job.
- [ ] Request `GET /jobs/<jobId>` and confirm the URL, schedule, method, enabled status, and next execution.
- [ ] Verify HTTP 200 in `GET /jobs/<jobId>/history` after a scheduled run. Record whether scheduled execution is verified or still pending.
- [ ] Record the job ID and verification results below. To stop it later, disable this job in cron-job.org or PATCH its `enabled` field to false.

## Execution Record

- Preparation: repository configuration points to localhost; no production backend URL or cron-job.org credentials were found in the checked configuration/environment.
- Account tooling: no available cron-job.org connector was found.
- Configuration verification: Python parsed the payload and confirmed GET, six requests per hour (144 per day), wildcard calendar fields, a valid timezone, no expiration, and an intentionally unset production URL.
- Activation: blocked pending production URL and account access; no live schedule has been created.

## References

- [cron-job.org API authentication and job configuration](https://docs.cron-job.org/rest-api.html).
- [Render free-service limits](https://render.com/docs/free): 750 running hours per workspace per calendar month; one continuously running service uses at most 744 hours in a 31-day month. Other free-tier limits and restarts still apply.
