# Guía rápida de defensa · PowerShell

La secuencia final con el orden de pantallas y comandos está en la [guía operativa](guia-exposicion-final.md).

[Preparación de la pila desechable](pruebas.md#preparar-la-pila-acid) y [credencial local de Grafana](pruebas.md#fases-12-a-15--observabilidad).

```powershell
docker version
docker compose version
$lab = @('compose','--env-file','.local/acid/stack.env','-p','securetask-p2-acid-validation',
  '-f','compose.yaml','-f','compose.emulator.yaml','-f','.local/acid/stack.yaml',
  '-f','compose.observability.yaml','--profile','observability')
docker @lab up -d --wait
docker @lab ps -a
curl.exe -fsS --max-time 5 http://127.0.0.1:18085/api/health
Start-Process 'http://localhost:18085'
Start-Process 'http://localhost:13001/d/securetask-observabilidad'
node scripts/prepare-defense.mjs --project securetask-p2-acid-validation
```

```powershell
$vt = './node_modules/vitest/vitest.mjs'
node $vt run backend/tests/task-filters.test.ts backend/tests/task-repository-contract.test.ts backend/tests/isp.test.ts backend/tests/http.test.ts -t 'composición de filtros|LSP|ISP|DIP' --maxWorkers=2
npm.cmd run test:e2e -- tests/e2e/tasks.spec.ts -g SRP
node $vt run backend/tests/task-acid.test.ts -t 'ACI-CP02|CON-CP03|AIS-CP03|AIS-CP04' --reporter=verbose
node scripts/test-durability.mjs --crash
npm.cmd run test:persistence -- --project securetask-p2-acid-validation --validate-only
node $vt run backend/tests/http.test.ts -t 'EXC-CP01|EXC-CP04|EXC-CP08|EXC-CP09|EXC-CP10|EXC-CP11'
curl.exe -i --max-time 5 http://127.0.0.1:18085/api/tasks
npm.cmd test -- backend/tests/postgres-privileges.test.ts -t PRIV-CP04 --reporter=verbose
docker @lab exec -T postgres psql -XAt -U securetask_app -d securetask_lsp_test -c 'select current_user,rolsuper,rolcreatedb,rolcreaterole from pg_roles where rolname=current_user'
```

```promql
sum by (operation) (increase(securetask_task_operations_total[5m]))
sum(increase(securetask_version_conflicts_total[5m]))
```

```logql
{service_name="securetask-api"} | json | event="task.state_changed"
```

```traceql
{ name = "task.update" }
```

```powershell
docker @lab stop
```
