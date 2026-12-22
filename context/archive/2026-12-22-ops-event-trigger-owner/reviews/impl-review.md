# Implementation review: ops-event-trigger-owner

Verdict: approve. The diff matches the plan: one condition in the routine query of `existing-database.sql` keeps every
event trigger function with its owner; schemas, tables, sequences, other routines and types move as before. The new
test failed three of four cases before the change and passes after it on Postgres 16; it creates and drops its own
database and roles. CHANGELOG 0.2.7 tells an app that already ran the recipe how to give the function back.
