# NestJS API

Planned modules:
- identity
- organizations
- memberships
- projects
- assets
- generations
- credits
- billing
- providers (admin/catalogue only; execution lives in Python)
- admin
- health

Rule: business invariants live here. Python workers must not implement their own credit or authorization rules.
