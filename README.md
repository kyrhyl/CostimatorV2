# Costimator

DPWH Integrated Cost Estimation System (Quantity Takeoff + DUPA/UPA + BOQ Management).

## Quick Start
```bash
cd Costimator
npm install
npm run dev
```

## Tests
```bash
npm test
```

## Environment
Create `Costimator/.env.local` with your MongoDB connection:
```
MONGODB_URI=your_mongodb_connection_string
```

If the local DNS resolver cannot resolve MongoDB Atlas SRV records, set
`MONGODB_DNS_SERVERS=8.8.8.8,1.1.1.1` in `.env.local` and restart the app.
This changes Node.js DNS resolution for the application process.

## Documentation
- `README.md` (root) is the project index
- Architecture and workflow notes currently live in the source tree and commit history
