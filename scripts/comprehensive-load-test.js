import http from 'k6/http';
import ws from 'k6/ws';
import { check, sleep } from 'k6';

// Read and parse .env.local file (k6 doesn't do this automatically)
const envFile = open('../.env.local');
function getEnvVar(name) {
    const match = envFile.match(new RegExp(`${name}=(.*)`));
    return match ? match[1].trim() : null;
}

const SUPABASE_URL = getEnvVar('NEXT_PUBLIC_SUPABASE_URL');
const SUPABASE_ANON_KEY = getEnvVar('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const SESSION_ID = '2a33d01f-9c27-453a-a2b9-9111cee3bc00';
const QUESTION_ID = '12ea93ba-5580-4b37-ae75-92d06f501e49';

// Configuration for the load simulation
export const options = {
    stages: [
        { duration: '30s', target: 500 },   // Fast ramp up
        { duration: '1m', target: 2000 },  // Target 2000 VUs
        { duration: '2m', target: 2000 },  // Stress at 2000 VUs
        { duration: '30s', target: 0 },    // Ramp down
    ],
    thresholds: {
        http_req_failed: ['rate<0.10'],    // Allow 10% failure for this extreme test
        http_req_duration: ['p(95)<2000'], // Allow up to 2s latency at this scale
    },
};

const params = {
    headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal',
    },
};

export default function () {
    // --- 1. SIMULATE VOTE (POST REQUEST) ---
    // At 2000 VUs, if each user votes every 10s, that's 200 votes/sec.
    // We'll sleep for a random time between 8s and 12s.
    sleep(Math.random() * 4 + 8);

    const votePayload = JSON.stringify({
        session_id: SESSION_ID,
        question_id: QUESTION_ID,
        answer: 'Heavy Load Test',
    });

    const voteRes = http.post(`${SUPABASE_URL}/rest/v1/responses`, votePayload, params);

    check(voteRes, {
        'vote status is 201': (r) => r.status === 201,
    });

    // --- 2. SIMULATE EMOJI SPAM (WEB SOCKET) ---
    const wsUrl = `${SUPABASE_URL}/realtime/v1/websocket?apikey=${SUPABASE_ANON_KEY}&vsn=1.0.0`;

    const res = ws.connect(wsUrl, null, function (socket) {
        socket.on('open', function () {
            // Join the reaction channel
            socket.send(JSON.stringify({
                topic: `realtime:reactions-${SESSION_ID}`,
                event: 'phx_join',
                payload: {},
                ref: 1
            }));

            // Spam 1 emoji every 1 second for the duration of the test
            // This will create MASSIVE broadcast load
            socket.setInterval(function () {
                socket.send(JSON.stringify({
                    topic: `realtime:reactions-${SESSION_ID}`,
                    event: 'reaction',
                    payload: { emoji: '🔥' },
                    ref: 2
                }));
            }, 1000);
        });

        // Stay connected for 15 seconds per iteration
        socket.setTimeout(function () {
            socket.close();
        }, 15000);

        socket.on('error', function (e) {
            // Common at high load
        });
    });

    check(res, { 'ws connected': (r) => r && r.status === 101 });
}
