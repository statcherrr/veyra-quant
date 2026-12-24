# Veyra Quant

**Test the idea before it tests your account.**

Veyra Quant is a quantitative research and backtesting workspace for exploring rule-based trading strategies against historical market data. It brings market analysis, strategy evaluation, portfolio-style comparisons, risk analytics, and market-regime exploration into one application.

> **Research and simulation only.** Veyra Quant does not connect to a brokerage or place live orders. Historical backtests are not predictions or guarantees of future performance.

## What it does

- **Markets** — Explore historical prices, chart instruments, and apply technical indicators.
- **Research Lab** — Compare 2–6 instruments over aligned date ranges, including returns, volatility, drawdown, and correlations.
- **Strategy Builder** — Inspect strategy rules and their configurable parameters.
- **Backtesting** — Run historical simulations with configurable capital, commission, slippage, and position sizing. Review equity curves, trades, and performance metrics.
- **Risk Analytics** — Examine drawdowns, rolling volatility, return distributions, and historical VaR/CVaR.
- **Regime Explorer** — Explore detected market states and regime transitions.
- **Experiments** — Compare strategy variants and sweep parameters over a common instrument and date window.
- **Compare** — Put two saved backtests side by side.

### Research integrity

The backtesting workflow is designed to make several assumptions visible:

- Signals are filled at the next bar's open rather than at the price that generated the signal.
- Commission and slippage are applied to entries and exits.
- Strategy results are shown alongside a buy-and-hold benchmark over the same test window.
- Missing or undefined metrics are not silently replaced with zero.
- The platform is long/flat: strategies can hold a position or cash, but do not short.

These safeguards reduce common sources of misleading backtest results, but they do not eliminate all forms of bias or guarantee that a strategy will work out of sample.

### Validation and robustness

- **Chronological holdout validation:** Backtesting includes a 70/30 in-sample/out-of-sample workflow. The same fixed parameters are evaluated on non-overlapping earlier and later windows; the later window is not used to select those parameters. This is a single holdout test, not walk-forward optimization.
- **Parameter sensitivity:** Experiments can sweep one parameter or compare strategy variants on a common window. Selecting the best result from that same window introduces selection bias; the winner should be evaluated on a separate holdout.
- **Regime context:** Regime Explorer classifies historical market states. Its output is descriptive context, not proof that a strategy is robust across regimes.
- **Execution assumptions:** Position size is a fraction of available cash committed per entry. Commission and slippage are modeled per side. Daily, weekly and monthly annualization use 252, 52 and 12 periods per year respectively; these conventions are not suitable for every 24/7 market.
- **Risk-free rate:** The annual input is converted to a per-bar rate for Sharpe and Sortino calculations. Results depend on the selected assumption.
- **Corporate actions and survivorship:** Yahoo Finance history is requested with adjusted prices (auto_adjust=True), which incorporates provider adjustments for splits and distributions. The platform does not currently maintain point-in-time constituent universes or delisted securities, so survivorship bias can remain in universe-level research.
- **Data gaps and revisions:** Incomplete OHLC bars are skipped; provider coverage, stale cache windows, missing observations and later vendor revisions can affect results. A successful fetch is not a guarantee of complete point-in-time data.

## Architecture

```text
veyra-quant/
├── backend/          # FastAPI application, API routes, SQLAlchemy models
├── frontend/         # Next.js application and UI
├── quant_engine/     # Backtesting, indicators, strategies, risk, regimes, data
├── docs/             # Project screenshots and supporting material
├── render.yaml       # Render Blueprint deployment configuration
└── LICENSE
```

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS, Recharts, Lightweight Charts
- **Backend:** FastAPI, Pydantic, SQLAlchemy
- **Quantitative computing:** NumPy, Pandas, SciPy, scikit-learn
- **Market data:** yfinance (Yahoo Finance)
- **Persistence:** SQLite by default through SQLAlchemy

## Run locally

You will need Python 3.12+ and Node.js (an active LTS release is recommended).

### 1. Clone the repository

```bash
git clone https://github.com/statcherrr/veyra-quant.git
cd veyra-quant
```

### 2. Start the backend

```bash
cd backend
python -m venv .venv

# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
# .venv\Scripts\Activate.ps1

python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The API is available at:

- API root: http://127.0.0.1:8000/
- Health check: http://127.0.0.1:8000/health
- Interactive API docs: http://127.0.0.1:8000/api/docs

The backend defaults to a local SQLite database. Its `DATABASE_URL` setting can be overridden with an environment variable. When started from `backend/`, the default `sqlite:///../veyra_quant.db` stores the database at the repository root.

### 3. Start the frontend

In a second terminal, from the repository root:

```bash
cd frontend
npm install
```

Create `frontend/.env.local` and point the Next.js rewrite at the backend:

```dotenv
NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:8000
```

Then start the development server:

```bash
npm run dev
```

Open http://localhost:3000.

The frontend sends API requests to relative `/v1` paths. Next.js rewrites those requests to `NEXT_PUBLIC_BACKEND_URL`.

## Deployment

Veyra Quant has two independently deployed services:

- **Frontend:** Vercel (Next.js)
- **Backend:** Render (FastAPI)

### Backend — Render

The repository includes a `render.yaml` Blueprint. To deploy it:

1. Open the [Render Blueprint dashboard](https://dashboard.render.com/blueprints).
2. Choose **New Blueprint Instance** and connect the `statcherrr/veyra-quant` GitHub repository.
3. Render should detect `render.yaml` and show the `veyra-quant-api` web service. Review the configuration and deploy.
4. When the first deploy finishes, open the service URL and verify `/health` returns `{"status":"healthy"}`. The interactive API docs are at `/api/docs`.

The Blueprint configures Python 3.12.8, installs `backend/requirements.txt`, starts Uvicorn on Render's assigned port, and uses SQLite.

**Database note:** the Blueprint uses Render's free web-service plan, which does not provide a persistent disk. SQLite data can be lost when the instance restarts, sleeps, or is redeployed. This is acceptable for an initial public demo where market data can be fetched again, but it is not durable storage. For persistent use, move to a paid Render instance with a persistent disk mounted at `/var/data` and set:

```text
DATABASE_URL=sqlite:////var/data/veyra_quant.db
```

Keep SQLite to one backend instance. For concurrent or larger-scale use, migrate to managed PostgreSQL and configure the SQLAlchemy driver.

### Frontend — Vercel

A Vercel project is linked to this repository with `frontend/` as its root directory.

1. Open the `veyra-quant` project in Vercel.
2. Add `NEXT_PUBLIC_BACKEND_URL` to the Production, Preview, and Development environments. Its value should be the Render service origin, for example `https://veyra-quant-api.onrender.com`, with no trailing slash.
3. Redeploy the frontend so the Next.js rewrite picks up the backend URL.
4. Test the Markets and Backtesting pages, and inspect the browser network panel if API requests fail.

The frontend sends requests to relative `/v1` paths, and Next.js rewrites those requests to the configured backend origin. The backend currently allows permissive CORS; review and tighten that policy before broader production use.

### Production considerations

- Free Render services can spin down when idle and have ephemeral filesystems; the first request after idle may be slow.
- yfinance depends on an external data provider. Availability, rate limits, symbol coverage, and historical data revisions can affect requests.
- Add monitoring, backups, and appropriate request/security controls before treating a public deployment as production infrastructure.
- Do not commit credentials, local environment files, or database files.

## Disclaimer

Veyra Quant is an educational quantitative research and simulation project. Backtests are sensitive to data quality, model assumptions, transaction-cost estimates, and parameter selection. Past performance does not predict future results. Nothing in the application is investment advice.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
