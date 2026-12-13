# SpineGuard 🦴🚨

**Your webcam won't let you turn into a shrimp anymore.**

SpineGuard is a real-time browser posture & fatigue guardian that blasts a continuous highway truck air-horn (or your own custom voice roasts) until you actually sit back up. Powered by MediaPipe Face Landmarker and the Web Audio API—100% client-side, zero lag, and zero video ever leaves your browser.

👉 **[Try It Live Now](https://muhammadumerarain.github.io/spineguard/)**

---

## Why I Built This

Late-night debugging sessions ruin your back before you even notice. Polite desktop notifications are way too easy to ignore—so I built an app that refuses to shut up until your spine is straight.

---

## What It Does

- **Relentless Continuous Alarm:** Synthesizes a 5-oscillator truck air-horn (or loops your own uploaded MP3s / recorded voice roasts) non-stop until you return to the green zone.
- **Smart Grace Buffer & AFK Detection:** Gives you a 1.5-second buffer so reaching for chai or stepping away from your desk never triggers a false alarm.
- **Head Tilt & Drowsiness Radar:** Tracks lateral neck tilt and Eye Aspect Ratio (EAR) alongside vertical nose-bridge drop ($\Delta Y$) to catch you nodding off.
- **Shareable Posture Receipt:** Generates a downloadable PNG summary card with your upright score, longest streak, and official spine verdict (*Titanium Spine* vs. *Certified Shrimp*).
- **1-Click Session Telemetry:** Exports second-by-second posture metrics (`score`, `drop`, `tilt`, `ear`) straight to CSV.

---

## Under the Hood

1. **468-Point Facial Mesh (`app.js`):** Runs `@mediapipe/tasks-vision` (`FaceLandmarker`) directly on your GPU via WebAssembly at webcam frame rate.
2. **Posture & Fatigue Math:**
   - **Slouch Drop:** Measures live nose-tip vertical shift ($y_{\text{nose}} - y_{\text{base}}$) against your 3-second calibrated baseline.
   - **Head Tilt:** Calculates $\theta = \left\vert{}\arctan2(\Delta y, \Delta x)\right\vert{}$ across outer eye landmarks (`33` and `263`).
   - **Eye Aspect Ratio (EAR):** Compares vertical eyelid opening to horizontal eye width to flag fatigue (`EAR < 0.19`).
3. **Zero-Asset Web Audio Engine:** Generates a detuned sawtooth air-horn passed through a `1950 Hz` low-pass biquad filter with an automated gain envelope—no external sound files required out of the box.

---

## Project Structure

```text
spineguard/
├── index.html   # Full-bleed video stage, floating dock & tabbed inspector
├── style.css    # Dark/Light theme tokens & responsive split layout
└── app.js       # MediaPipe loop, Web Audio synth & receipt generator
