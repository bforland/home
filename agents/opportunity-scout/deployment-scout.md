---
agent: ./agent.md
environment_id: ./environment.yaml
# The vlt_ id from claude-lock.json (vault.yaml).
vault_ids:
  - vlt_011Ci4BsxBxkuGB3ojnmQq2C
async_tools:
  type: enabled
# $6 per run.
budget:
  type: limit
  max_list_cost:
    amount: "600"
    currency: USD
# Mondays, 06:47 Denver.
schedule: {type: cron, expression: "47 6 * * 1", timezone: America/Denver}
---

Run this week's opportunity scout.
