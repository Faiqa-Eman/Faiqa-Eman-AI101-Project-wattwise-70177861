# WattWise ML Forecasting Experiment (`/ml`)

This folder contains the offline Python machine-learning experimentation pipeline described in **Section 4 & Section 5A** of the *WattWise Project Blueprint* and **Section 10** of the *Full-Stack Project Guide*.

## Production App vs. Offline ML Experiment

1. **Live Next.js / Vercel App (`/api/predict` — Phase 3):**
   - Runs 100% natively in Node.js serverless functions on Vercel without depending on a local laptop or external Python server.
   - Uses the household's verified bill history (**weighted moving average + Lahore seasonal cooling/heating index**, calibrated from NASA POWER monthly temperature/irradiance profiles) and can ingest exported JSON coefficients from this notebook.

2. **Offline Python Experiment (`rewd_p_forecasting_experiment.ipynb`):**
   - Evaluates time-series household electricity forecasting on the **LUMS Residential Energy and Weather Data Pakistan (REWD-P)** dataset.
   - Compares a **Linear Regression** baseline against **Random Forest** and **XGBoost** using a strict **chronological train / validation / test split** (no random shuffling, preventing future data leakage).
   - Reports **MAE (kWh)**, **RMSE (kWh)**, and **MAPE (%)** for Chapter 6 (*Testing & Evaluation*) of the Final Project Report.

---

## How to Add the REWD-P Dataset Later

1. Download **REWD-P** from the LUMS Energy Institute portal:
   - https://lei.lums.edu.pk/datasets/residential-energy-and-weather-data-pakistan.html
2. Place your CSV file(s) inside `ml/data/` (for example `ml/data/rewd_p_households.csv`).
   - Note: `.gitignore` automatically excludes `ml/data/*.csv` so licensed raw dataset files are never accidentally pushed to GitHub.
3. Install Python packages (using your Anaconda environment):
   ```bash
   pip install pandas numpy scikit-learn xgboost matplotlib jupyter
   ```
4. Launch the notebook:
   ```bash
   jupyter notebook ml/rewd_p_forecasting_experiment.ipynb
   ```
   *(If `ml/data/rewd_p_households.csv` is not present yet, the notebook automatically runs a clearly labeled synthetic Lahore household sanity-check simulation so you can verify the entire training & evaluation pipeline immediately.)*
