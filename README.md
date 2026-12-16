# PontoCerto GPS

Aplicação web mobile-first para controle de ponto eletrônico com validação por **geolocalização (*geofence*)** e **selfie**. Projeto full-stack construído como peça de portfólio com foco em regras de negócio no servidor, segurança de autenticação, experiência mobile-first e código testado.

> **Aviso de portfólio e conformidade legal:** Este projeto tem fins exclusivamente demonstrativos e educacionais. Ele **não** é um sistema de ponto homologado nem atende, por si só, à **Portaria 671/2021 do MTE** ou a requisitos legais trabalhistas brasileiros. Em conformidade com boas práticas de privacidade (**LGPD**), a geolocalização e a selfie do dispositivo são coletadas **apenas no momento do cadastro biométrico inicial e do registro de ponto**, com finalidade informada na interface.

---

## Problema que resolve

Equipes presenciais e híbridas frequentemente enfrentam registros de ponto feitos fora do local de trabalho, marcações por terceiros, relógios inconsistentes entre dispositivos e interfaces web mal adaptadas ao uso em celular. O **PontoCerto GPS** centraliza:

- Cálculo e bloqueio de cerca eletrônica (*geofence*) no **servidor** usando a fórmula de Haversine.
- **Validação por selfie:** cadastro inicial obrigatório da primeira foto de referência e conferência facial em cada batida (somente o administrador pode redefinir a selfie cadastrada).
- Validação de precisão mínima do GPS (`±100 m`), evitando check-ins imprecisos por rede/IP.
- Registro com **horário oficial do servidor** exibido em `America/Sao_Paulo`, mitigando adulterações de relógio local.
- Sequência diária guiada e validada no backend (`Entrada → Pausa → Volta → Saída`), com **intervalo de almoço flexível** e contabilização automática de **Horas Extras** e **Banco de Horas**.

---

## Funcionalidades

### Para o Funcionário
- **Cadastro e validação por selfie (`/`):** na primeira entrada, o funcionário cadastra sua selfie de referência (câmera ao vivo ou upload comprimido automaticamente); a partir daí, cada registro exige selfie compatível + GPS válido.
- **Check-in por GPS (`/`):** leitura da posição atual, comparação com os locais vinculados, distância formatada (`m` até 999 m e `km` a partir de 1.000 m), precisão do GPS sem casas decimais excessivas, relógio e contadores em tempo real e data por extenso em `pt-BR`.
- **Controles flexíveis de jornada:** escolha do intervalo de almoço/descanso (`30`, `45`, `60`, `90`, `120 min` ou personalizado de `15` a `240 min`) com previsão de retorno, e alternância entre **Banco de horas** e **Hora extra** para o excedente da jornada.
- **Ponto fora do horário com justificativa:** caso esqueça de bater o ponto no horário, o funcionário pode marcar *"Esqueci de bater no horário"*, informar o horário real da ocorrência e enviar justificativa obrigatória em texto (registrada com trilha de auditoria do servidor e status de revisão).
- **Stepper interativo e resumo do dia:** 4 botões de etapas com exibição da hora registrada/atual/prevista logo abaixo, tempo trabalhado, tempo em pausa, saldo de horas extras / banco de horas e lista dos registros do dia.
- **Histórico com filtros e exportação (`/historico`):** filtros combináveis de período (`7`, `30` ou `90` dias, persistidos na sessão) e tipo (`Todos`, `Entrada`, `Pausa`, `Volta`, `Saída`), além de download em **CSV** (UTF-8 com BOM) respeitando o filtro ativo.
- **Ajustes (`/ajustes`):** perfil, status da selfie e jornada diária, locais de trabalho vinculados (somente leitura), alternância real de tema (**Claro / Escuro / Sistema**) com persistência em `localStorage` e logout.

### Para o Administrador
- **Planilha Excel (`.xlsx`) e Banco de Horas (`/admin`):** consolidação por funcionário e espelho diário com filtro de `7/30/90` dias e download em **Excel (`.xlsx`)** via `openpyxl` (`Resumo por Funcionario` e `Espelho Diario`).
- **Gestão e aprovação (`/admin`):** cadastro/remoção de locais de trabalho, cadastro de usuários, edição de carga diária, intervalo padrão e regime (`Banco de horas` / `Hora extra` / `Sem compensação`), vínculo funcionário × local, redefinição de selfie e **aprovação/rejeição de justificativas fora do horário**.

---

## Stack tecnológica

| Camada | Tecnologia | Motivo da escolha |
|---|---|---|
| **Backend** | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic v2 | Tipagem forte, validação automática de entrada/saída, OpenAPI nativa e alta produtividade |
| **Imagem & Planilha** | Pillow (`PIL`), OpenPyXL | Processamento de selfie sem dependências pesadas de GPU e exportação `.xlsx` formatada para o Admin |
| **Banco de dados** | PostgreSQL 16 (SQLite isolado em testes) | Integridade relacional com restrição única diária por usuário/etapa |
| **Autenticação** | `bcrypt` + JWT (`PyJWT`) | Hash seguro de senhas sem cadastro público e sessão persistente stateless |
| **Frontend** | React 18, TypeScript, Vite, Lucide Icons | Interface mobile-first responsiva com largura máxima controlada em desktop e troca de tema instantânea via CSS tokens |
| **Qualidade & CI** | Pytest, Vitest, Testing Library, Ruff, ESLint, GitHub Actions | Cobertura das regras críticas de geofence, selfie, sequência, banco de horas, filtros e planilhas |
| **Infraestrutura** | Docker, Docker Compose, Nginx | Subida reproduzível de banco, API e frontend com um único comando |

---

## Arquitetura

```mermaid
flowchart LR
  User["Navegador / Mobile\n(Geolocation + Camera API)"] -->|"HTTP :5173"| Nginx["Frontend React + Vite\n(Nginx Proxy /api, 8 MB max)"]
  Nginx -->|"/api/*"| API["FastAPI (Python 3.12)\nAuth JWT · Geofence Haversine · Selfie · Clock America/Sao_Paulo"]
  API -->|"SQLAlchemy 2"| DB[("PostgreSQL 16")]
```

---

## Como rodar

### Opção 1 — Com Docker Compose (recomendado)

Pré-requisitos: Docker e Docker Compose v2.

```bash
cp .env.example .env
docker compose up --build
```

Acesse:
- **Aplicação Web:** http://localhost:5173
- **Documentação interativa da API (Swagger):** http://localhost:8000/docs

### Opção 2 — Desenvolvimento local (sem Docker)

#### Backend
```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
*(Por padrão, sem `DATABASE_URL` configurada, o backend usa um banco SQLite local `./pontocerto_local.db` e cria os dados de demonstração automaticamente.)*

#### Frontend
```bash
cd frontend
npm install
npm run dev
```

---

## Usuários de demonstração

O seed automático (`SEED_DEMO_DATA=true`) cria o local **Escritório Central** (`-23.5613, -46.6565`, raio de `100 m` — região da Av. Paulista, São Paulo) e duas contas:

| Perfil | E-mail | Senha |
|---|---|---|
| **Funcionário** | `ana.silva@pontocerto.demo` | `Ponto@123` |
| **Administrador** | `admin@pontocerto.demo` | `Admin@123` |

### Dica para testar a geofence no navegador (Chrome DevTools)

1. Abra o DevTools (`F12`) → menu `⋮` → **More tools** → **Sensors**.
2. Em **Location**, selecione **Custom location...** e informe:
   - **Dentro do raio:** Latitude `-23.5613`, Longitude `-46.6565`.
   - **Fora do raio:** Latitude `-23.5713`, Longitude `-46.6565` (aprox. `1,11 km`).
3. Toque em **Atualizar localização** na tela inicial do app.

---

## Decisões técnicas

1. **Geofence sempre no servidor:** o frontend exibe a distância calculada em tempo real para dar feedback imediato, mas o endpoint `POST /api/records` recalcula a distância de Haversine no backend a partir das coordenadas persistidas do local vinculado e **bloqueia** registros fora do raio (`HTTP 403`).
2. **Validação por selfie com trava administrativa:** o próprio funcionário cadastra sua primeira selfie; após cadastrada, apenas o administrador pode redefini-la. Para manter o projeto leve e portável em Docker/CI sem GPU, a comparação utiliza descritor perceptual via `Pillow` (grade normalizada + `dHash` + histograma); em produção, recomenda-se substituir o módulo `app/selfie.py` por embeddings faciais profundos + prova de vida (*liveness*).
3. **Precisão mínima de GPS (`100 m`):** leituras com precisão pior que `100 m` são bloqueadas (`HTTP 422`) com orientação para o usuário aguardar ou atualizar o GPS, evitando falsos positivos por geolocalização aproximada de IP/Wi-Fi.
4. **Horário do servidor em `America/Sao_Paulo`:** o relógio da tela é apenas visual; o instante gravado em banco é sempre `datetime.now(UTC)` no servidor e exibido/exportado no fuso `America/Sao_Paulo`.
5. **Sequência fixa diária e contabilização de horas:** a jornada segue estritamente `Entrada → Pausa → Volta → Saída` uma vez por dia (`UniqueConstraint(user_id, work_date, record_type)`), com pausa flexível definida pelo funcionário e apuração automática de **Horas Extras** ou **Banco de Horas** contra a carga diária configurada.

---

## Screenshots

<!-- Screenshot: Tela de Login com preenchimento rápido de demonstração -->
> *[Espaço reservado para screenshot — Tela de Login]*

<!-- Screenshot: Cadastro da primeira selfie e Tela Inicial (Modo Claro e Modo Escuro) -->
> *[Espaço reservado para screenshot — Selfie + Tela Inicial (Dentro e Fora do raio / Claro e Escuro)]*

<!-- Screenshot: Histórico com filtros combináveis e Exportação CSV -->
> *[Espaço reservado para screenshot — Histórico e Exportação CSV]*

<!-- Screenshot: Painel Administrativo com Planilha Excel e Banco de Horas -->
> *[Espaço reservado para screenshot — Painel Admin e Planilha `.xlsx`]*

---

## Testes automatizados

```bash
# Backend (Ruff + Pytest)
cd backend
ruff check .
pytest -v

# Frontend (ESLint + Vitest + Build)
cd frontend
npm run lint
npm run test
npm run build
```

---

## Próximos passos

- Biometria facial por embeddings profundos + detecção de prova de vida (*liveness*)
- Edição e exclusão auditada de registros
- Solicitação e justificativa de faltas/atrasos com anexo
- Gestão de escalas de trabalho, adicional noturno e calendário de feriados
- Fluxo de aprovação de gestor para marcações excepcionais
- Migrações versionadas com Alembic e geração de arquivos legais (AFD/AEJ) caso evolua para conformidade com a Portaria 671
