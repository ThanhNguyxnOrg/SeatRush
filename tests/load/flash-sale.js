import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:8080';
const PROFILE = __ENV.PROFILE || 'local';

export const options = PROFILE === 'flash-sale-10k'
  ? {
      stages: [
        { duration: '15s', target: 1000 },
        { duration: '30s', target: 10000 },
        { duration: '30s', target: 10000 },
        { duration: '15s', target: 0 },
      ],
      thresholds: {
        http_req_failed: ['rate<0.05'],
      },
    }
  : {
      stages: [
        { duration: '10s', target: 50 },
        { duration: '20s', target: 150 },
        { duration: '10s', target: 0 },
      ],
      thresholds: {
        http_req_failed: ['rate<0.05'],
      },
    };

export default function () {
  const userID = `vu-${__VU}-${__ITER}`;
  const evRes = http.get(`${BASE_URL}/api/v1/events`, {
    headers: { 'X-User-ID': userID },
  });
  check(evRes, { 'events 200': (r) => r.status === 200 });
  if (evRes.status !== 200) return;

  const events = evRes.json('events') || [];
  if (events.length === 0) return;
  const eventID = events[0].id;

  const joinRes = http.post(`${BASE_URL}/api/v1/events/${eventID}/queue/join`, null, {
    headers: { 'X-User-ID': userID },
  });
  check(joinRes, { 'queue join ok': (r) => r.status === 200 || r.status === 429 });

  sleep(0.5);
}
