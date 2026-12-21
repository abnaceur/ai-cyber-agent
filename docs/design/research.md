# Operations workspace research

## Wazuh
Fleet status, inventory and domain-specific investigation pages share a dashboard. Separating fleet availability from the security results of its assessments helps operators diagnose missed coverage. The number of domain menus can increase the time needed to find a specific assessment. [Documentation and dashboard screenshots](https://documentation.wazuh.com/current/getting-started/components/wazuh-dashboard.html#agents-monitoring-and-configuration)

![Wazuh agent monitoring dashboard](https://documentation.wazuh.com/current/_images/agents-monitoring1.png)

## Elastic Security
Persistent filtering and contextual inspection keep an analyst close to the event under review. Layered flyouts can make keyboard focus and narrow-screen navigation difficult to follow. AEGIS uses a single labeled dialog for the current record and returns focus to the originating control. [Investigation UI](https://www.elastic.co/docs/solutions/security/get-started/elastic-security-ui)

![Elastic search and time filter](https://www.elastic.co/docs/solutions/images/security-search-bar.png)

## DefectDojo
The overview places time-bounded finding counts above trends. The counts help operators select a workload, while a historical distribution requires sufficient real observations. AEGIS uses measured outcomes from completed assessments and an explicit empty state until evidence exists. [Dashboard](https://docs.defectdojo.com/metrics_reports/dashboards/introduction_dashboard/)

![DefectDojo dashboard reference](https://docs.defectdojo.com/images/dashboard.png)

## Original layout
Use a persistent organization switcher, a command center with coverage, approval and finding counts, then an assessment-outcome panel and a mission register. Make scope, evidence digests and review states visible in drill-downs. Provide a visible action for each keyboard shortcut. Allow record cards to stack on phones, place the navigation inside a dismissal-aware dialog and repeat chart values as text. These are design decisions for AEGIS. Reference products were reviewed through their published documentation, with no direct mobile accessibility audit of their installations.
