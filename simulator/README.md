# GreenWave — Emergency Corridor Simulator

GreenWave is a browser-based proof of concept that compares conventional fixed-time traffic signals with a predictive ambulance signal-pre-emption controller. It is designed for the OpenVerse '26 hackathon.

## Run locally

No build step, package manager, backend, API key, or installation is required. Open `index.html` in a modern browser (Chrome, Edge, or Firefox). For the best experience, serve the folder with any static file server.

## Demo controls

- **Run quick demo** starts a seeded rush-hour comparison.
- Open `index.html?demo=1` to start that quick demo automatically from the main site.
- **Traffic scenario** switches between normal, rush-hour, and rainy traffic parameters.
- **Fixed green phase** changes the baseline signal duration.
- **Simulation speed** changes playback speed without changing simulation time steps.
- **Pause / Resume** freezes both simulations together.
- **New traffic** changes the deterministic seed and regenerates both traffic worlds.
- **Commander Mode** allows signal switching by clicking junctions on the left map.

## How the prototype works

1. A queue-weighted Dijkstra search selects a route across the 5 × 3 junction grid.
2. The GreenWave controller estimates ambulance ETA to upcoming junctions.
3. It compares ETA with amber, all-red, start-up, queue-clearance, and safety time, requesting the approach green early enough to clear the queue.
4. After the ambulance passes, normal signal operation resumes and the controller provides a recovery green interval.

## Project structure

| File | Responsibility |
| --- | --- |
| `index.html` | Accessible dashboard structure and controls |
| `style.css` | Responsive visual system and layout |
| `js/data.js` | Corridor dimensions, timing constants, traffic presets |
| `js/sim.js` | Traffic model, Dijkstra routing, signal state machine, pre-emption logic |
| `js/draw.js` | Canvas corridor and vehicle renderer |
| `js/app.js` | Controls, synchronized animation, telemetry and result state |

## Important limitations

This is an educational simulation, not a deployed traffic-control system. The corridor is a stylized grid rather than a surveyed Indian road network. Traffic is represented by simplified queues, vehicle arrivals are stochastic, and the results are not calibrated or validated against field data. The routing and signal controller are deterministic rule-based algorithms; this is not a trained machine-learning model. It does not connect to live CCTV, traffic feeds, ambulances, or municipal signal infrastructure. It must not be used to make real emergency-routing or signal-control decisions.
