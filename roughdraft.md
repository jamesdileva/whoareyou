# Data Mirror: Personal Identity & Ad Profile Analyzer
## System Architecture & Technical Specification

---

## 1. Executive Summary

**Data Mirror** is a privacy-first system architecture designed to analyze exported personal data archives (e.g., Google Takeout, Meta Information Archives) and synthesize a transparent, multi-dimensional "Digital Persona Report." 

By combining local data parsing, token-efficient aggregation pipelines, and Large Language Model (LLM) reasoning, Data Mirror reveals what tech companies and ad platforms infer about a user—including demographic brackets, psychographic traits, commercial intent, and behavioural patterns.

---

## 2. High-Level System Architecture

                                  [ USER ENVIRONMENT ]
  +----------------------------------------------------------------------------------+
  |                                                                                  |
  |  +--------------------+       +-----------------------+      +----------------+  |
  |  |  Data Platform     |       |  Local File Upload    |      |  User Browser /|  |
  |  |  (Google Takeout,  | ----> |  & Extraction Engine  | ---> |  Desktop UI    |  |
  |  |   Meta Archive)    |       |  (Zero Server Upload) |      |  (Dashboard)   |  |
  |  +--------------------+       +-----------------------+      +-------+--------+  |
  |                                                                      |           |
  +----------------------------------------------------------------------|-----------+
                                                                         |
                                                                         v
                                                  +------------------------------+
                                                  |   Sanitized Aggregation     |
                                                  |   & Token Buffer Layer       |
                                                  +--------------+---------------+
                                                                 |
                                                                 v
                                                  +------------------------------+
                                                  |  Inference Engine / LLM      |
                                                  |  (Local / API Pipeline)      |
                                                  +--------------+---------------+
                                                                 |
                                                                 v
                                                  +------------------------------+
                                                  |  Persona Synthesis &         |
                                                  |  Visualization Engine        |
                                                  +------------------------------+

---

## 3. Core Subsystems & Technical Details

### Module A: Ingestion & Extraction Layer
* **Input Handling:** Accepts raw `.zip`, `.tgz`, or uncompressed directory structures exported from standard "Download Your Information" tools.
* **Format Parsers:**
  * **Google Takeout:** Parses `MyActivity.json`, `SearchHistory.json`, `WatchHistory.json`, `Location History.json`, and `Chrome.json`.
  * **Meta Archives:** Parses `ads_and_businesses/`, `about_you/`, and `interactions/`.
* **Zero-Trust File Boundary:** All decompression, initial file traversal, and file scanning occur strictly inside client-side memory or local worker threads.

---

### Module B: Parsing, Normalization & Feature Extraction
Raw dump files are heavily padded with structural metadata, HTML tags, and repetitive timestamps. This module converts messy multi-gigabyte raw data into concise behavioral vectors.

1. **Filtering & Deduplication:** Removes automated requests, background pings, duplicate clicks, and media streaming buffers.
2. **Feature Extraction Engine:**
   * **Search Intent Signals:** Extracts search query strings, categorizes domain intent (e.g., *E-commerce*, *Technical/Code*, *Health*, *Finance*).
   * **Media/Content Consumption:** Extracts video titles, channel categories, watch frequency, and topic clusters.
   * **Geographic & Temporal Activity:** Extracts top activity times (circadian rhythm profiling) and coarse location centroids (city/region level).
3. **Chunking & Token Management:** Groups processed signals into structured JSON schemas sized for LLM context windows (e.g., 8k to 32k token blocks per domain).

---

### Module C: Inference Engine & Prompt Pipeline

The Inference Engine receives structured behavioral JSON blocks and uses systematic multi-stage prompting to derive persona profiles.

#### Multi-Stage Inference Pipeline
1. **Stage 1 (Domain Synthesis):** Analyzes individual streams (e.g., Search history vs. YouTube watch history) independently to produce mini-summaries.
2. **Stage 2 (Cross-Domain Mapping):** Fuses sub-summaries to identify overlapping patterns, commercial interest triggers, and demographic indicators.
3. **Stage 3 (Ad-Broker Simulation):** Prompts the model to act as a programmatic ad-bidding engine and categorize the user according to standard IAB (Interactive Advertising Bureau) taxonomy segments.

---

### Module D: Privacy Architecture Options

| Architecture Option | Processing Location | Model Hosting | Data Privacy Level | Setup Complexity |
| :--- | :--- | :--- | :--- | :--- |
| **Option 1: Fully Local (Air-Gapped)** | On-Device (Desktop App) | Local LLM (Llama 3, Gemma 2 via Ollama) | **Maximum** (Zero external network calls) | Moderate (Requires GPU/RAM) |
| **Option 2: Hybrid API** | Local Parsing, Cloud Inference | API with Zero-Data Retention (e.g., Gemini API) | **High** (Only sanitized summaries sent) | Low (Runs in web browser) |

---

## 4. Structured LLM System Prompt Schema

SYSTEM PROMPT: AD-BROKER PERSONA REVERSE-ENGINEER

ROLE:
You are an expert algorithmic auditor and programmatic advertising profiler. 
Your task is to analyze sanitized user activity logs and construct the exact "Digital Persona" that commercial platforms and data brokers have derived about this user.

INPUT DATA:
- Sanitized user activity (searches, video views, content interactions, temporal metadata).

OUTPUT REQUIREMENTS:
Construct a structured profile covering the following dimensions:

1. DEMOGRAPHIC PROFILE (INFERRED):
   - Estimated Age Range (with confidence score % and key evidence)
   - Income Bracket / Economic Tier
   - Education Level & Likely Occupation
   - Household / Relationship / Parental Status

2. PSYCHOGRAPHIC & BEHAVIORAL TRAITS:
   - Primary Hobbies & Passion Points
   - Technical Savviness & Tool Preference
   - Media Consumption Habits & Attention Span Metrics

3. COMMERCIAL & IN-MARKET INTENT (IAB TAXONOMY):
   - Products/Services currently "In-Market" to buy
   - High-Value Target Categories (e.g., Real Estate, Auto, SaaS, Luxury Goods)
   - Estimated Customer Lifetime Value (LTV) Category (Low / Medium / High)

4. ANOMALIES & SURPRISING INFERENCES:
   - Misleading or unexpected profile tags created by unusual searches or edge-case behavior.

FORMATTING:
Output structured Markdown with clear headings, bullet points, and brief evidence citations from the input log.

---

## 5. Sample Output Presentation (User Dashboard)

+-----------------------------------------------------------------------------------+
|  DATA MIRROR // AD PROFILE ANALYSIS REPORT                                        |
+-----------------------------------------------------------------------------------+
|  OVERALL AD-VALUE TIER: High Value (Tech / Game Dev / Creator Segment)            |
|                                                                                   |
|  [DEMOGRAPHICS]                                                                   |
|  * Inferred Age: 24–34 years old (Confidence: High)                              |
|  * Occupation: Content Creator / Twitch Streamer / Software Developer             |
|  * Tech Profile: Power User (Local LLMs, 3D modeling pipelines, Custom UI Work)   |
|                                                                                   |
|  [TARGETING CATEGORIES / IAB SEGMENTS]                                            |
|  * In-Market for: High-Performance Workstation Hardware, Stream Overlays, 3D Tools|
|  * Ad Categories: "Early Technology Adopter", "Game Developer", "Digital Artist"  |
|                                                                                   |
|  [SURPRISING Algorithmic Inferences]                                              |
|  * Classified as "In-Market for Real Estate" due to modular environment searches.  |
+-----------------------------------------------------------------------------------+

---

## 6. Implementation Roadmap

1. **Phase 1 (Parser Engine):** Write client-side JavaScript / Python parsers for Google Takeout `MyActivity.json` and Meta archive files.
2. **Phase 2 (Sanitization Pipeline):** Implement token-stripping logic to eliminate timestamps, HTML tags, and redundant metadata.
3. **Phase 3 (LLM Integration):** Integrate Ollama/Local LLM bindings alongside cloud API fallback options.
4. **Phase 4 (UI & Visualization):** Build a responsive dashboard rendering demographic gauges, IAB segment tags, and exportable markdown summaries.




2. How to Get Your Actual Background Check Data

If you want to see the official background check data companies hold on you (criminal records, eviction history, employment history, credit risk ratings), you have to pull reports directly from Consumer Reporting Agencies (CRAs):

    Major Data Brokers & Public Record Aggregators:

        LexisNexis: Offers a free Full File Disclosure request under statutory privacy laws. This contains property records, vehicle titles, address histories, and associated family contacts.

        Acxiom: Allows you to request a Personal Data Report to see commercial profile categories.

    Credit & Screening Agencies:

        AnnualCreditReport.com: Official access to Equifax, Experian, and TransUnion credit files.

        Checkr / Sterling / HireRight: If you've applied for a job, gig app, or housing recently, you can request a copy of the candidate background report generated by these specific screeners.

Integrating This into the "Data Mirror" App

In an architecture like the Data Mirror plan, you could allow users to drag-and-drop both their Google Takeout JSON (behavioral data) AND their LexisNexis/Credit PDF exports (official background check data) into the app.

The LLM could then cross-reference the two streams to highlight discrepancies between who official records say you are versus what your daily digital behavior shows.


[ User Uploads Candidate Reports / LexisNexis PDF ]
                        │
                        ▼
[ Local Parser & LLM Audit Engine ]
                        │
                        ▼
[ Pre-Employment Risk & Red Flag Report ]
  ├── Date Discrepancies (e.g., Resume says March, Official log says June)
  ├── Misclassified Job Titles
  ├── Mixed-Identity Flags (Public records belonging to a namesake)
  └── Action Plan (Direct dispute links under FCRA rights)



  [ User Flow ]
  1. App gives the user direct legal request links 
     (e.g., "Click here to download your free report from LexisNexis / Equifax").
  2. User completes the 2-minute identity verification on the provider's site.
  3. Once the user receives their PDF report, they upload/drag-and-drop it into the app.
  
[ LLM Audit Engine ]
  4. App parses the PDF locally, extracts job titles, dates, court codes, and flag tags.
  5. LLM generates a clean "Pre-Employment Risk & Red Flag Report."


  The Audit Dashboard (What the App Uncovers)

By feeding both sources into an LLM parser, the app cross-references your daily reality against institutional files to reveal three high-value insights:
1. Resume & Verification Discrepancies (Red Flag Detector)

    The Problem: The most common reason candidates get stalled in background checks isn't criminal history—it's small date or title mismatch errors between what they put on a resume versus what former HR departments logged.

    The App Output: "Your resume lists your start date as March 2021, but Equifax/The Work Number logs state April 2021. Fix this 1-month gap on applications to prevent automatic flags."

2. The Skill/Role Mismatch (Behavior vs. Paper)

    The App Output: "Institutional records view you strictly as a 'Junior Support Specialist' based on legacy job titles, but your Google Takeout activity shows heavy engagement with 3D environment tools, LLM pipelines, and system scripting. Highlight project-based portfolio links on applications to bridge this gap."

3. Data Integrity & Verification Trail

    The App Output: "Shows 3 verifier inquiries from background check agencies over the last 12 months. Zero negative court or credit flags detected."

Combining these two specific datasets covers both how advertisers target you and how hiring teams evaluate you.