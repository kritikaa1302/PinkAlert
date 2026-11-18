import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Circle, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const markerIcon = new L.DivIcon({ className: '', html: '<div style="width:22px;height:22px;background:#e11d48;border:4px solid white;border-radius:50%;box-shadow:0 0 0 8px #e11d4830,0 2px 8px #0005"></div>', iconSize: [22,22], iconAnchor: [11,11] });
function FollowMarker({ position }) { const map = useMap(); useEffect(() => { if (position) map.flyTo(position, Math.max(map.getZoom(), 16), { duration: 0.8 }); }, [position, map]); return null; }

export default function LiveTracking() {
  const token = window.location.pathname.split('/').filter(Boolean).pop();
  const [tracking, setTracking] = useState(null);
  const [error, setError] = useState('Loading secure tracking session…');
  const [lastUpdated, setLastUpdated] = useState(null);
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
        const response = await fetch(`${base}/sos/track/${encodeURIComponent(token)}`, { cache: 'no-store' });
        const json = await response.json();
        if (!mounted) return;
        if (json.active === false) { setTracking({ active: false, message: json.message }); setError(''); return; }
        if (!response.ok || !json.success) throw new Error(json.message || 'Unable to load tracking session');
        setTracking(json.data); setLastUpdated(new Date(json.data.location.recordedAt)); setError('');
      } catch (e) { if (mounted) setError(e.message); }
    };
    load(); const timer = setInterval(load, 5000);
    return () => { mounted = false; clearInterval(timer); };
  }, [token]);

  if (error) return <main className="min-h-screen grid place-items-center bg-rose-50 p-6"><div className="max-w-md rounded-3xl bg-white p-8 text-center shadow-xl"><div className="text-4xl mb-3">🛡️</div><h1 className="text-xl font-bold text-rose-900">PinkAlert Live Tracking</h1><p className="mt-3 text-gray-600">{error}</p><p className="mt-4 text-xs text-gray-400">If this is a local test, the guardian's device must be able to reach the backend URL configured for the tracking link.</p></div></main>;
  if (tracking?.active === false) return <main className="min-h-screen grid place-items-center bg-emerald-50 p-6"><div className="rounded-3xl bg-white p-8 text-center shadow-xl"><div className="text-4xl">✓</div><h1 className="mt-3 text-xl font-bold text-emerald-800">SOS Resolved</h1><p className="mt-2 text-gray-600">{tracking.message}</p></div></main>;
  if (!tracking) return <main className="min-h-screen grid place-items-center">Loading…</main>;
  const { latitude, longitude, accuracy } = tracking.location; const position = [latitude, longitude];
  return <main className="min-h-screen bg-rose-50 p-3 sm:p-6"><div className="mx-auto max-w-5xl overflow-hidden rounded-3xl bg-white shadow-xl"><header className="bg-rose-700 p-5 text-white"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-rose-100">PinkAlert · Emergency tracking</p><h1 className="mt-1 text-2xl font-black">{tracking.userName}'s live location</h1></div><span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">● SOS ACTIVE</span></div><p className="mt-2 text-sm text-rose-100">This page refreshes automatically every 5 seconds while the SOS is active.</p></header><div className="grid grid-cols-1 gap-0 md:grid-cols-[1fr_280px]"><div className="h-[58vh] min-h-[360px]"><MapContainer center={position} zoom={16} scrollWheelZoom className="h-full w-full"><TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/><Marker position={position} icon={markerIcon}><Popup>{tracking.userName} · Current reported position</Popup></Marker>{Number.isFinite(accuracy) && <Circle center={position} radius={accuracy} pathOptions={{ color: '#e11d48', fillOpacity: 0.08 }}/>}<FollowMarker position={position}/></MapContainer></div><aside className="space-y-4 p-5"><div><p className="text-xs font-bold uppercase tracking-wider text-gray-400">Last known coordinates</p><p className="mt-1 font-mono text-sm">{latitude.toFixed(6)}, {longitude.toFixed(6)}</p></div><div><p className="text-xs font-bold uppercase tracking-wider text-gray-400">Last location update</p><p className="mt-1 font-semibold">{lastUpdated?.toLocaleString()}</p></div><div><p className="text-xs font-bold uppercase tracking-wider text-gray-400">GPS accuracy</p><p className="mt-1 font-semibold">{Number.isFinite(accuracy) ? `±${Math.round(accuracy)} metres` : 'Not provided'}</p></div><a className="block rounded-xl bg-rose-700 px-4 py-3 text-center font-bold text-white" href={`https://www.google.com/maps?q=${latitude},${longitude}`} target="_blank" rel="noreferrer">Open in Google Maps</a><div className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">If the location stops updating, the phone may have lost connectivity, GPS permission, or background-location access. Call the person and emergency services if needed.</div><p className="text-xs text-gray-400">SOS started {new Date(tracking.triggeredAt).toLocaleString()}</p></aside></div></div></main>;
}
