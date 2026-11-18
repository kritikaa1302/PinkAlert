import React, { useEffect, useState, useCallback } from 'react';
import { adminAPI } from '../utils/api';

const TABS = ['Overview', 'Users', 'SOS Alerts', 'Activity'];

const fmt = (d) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '-');

const Badge = ({ color = 'gray', children }) => {
    const colors = {
        gray: 'bg-gray-100 text-gray-700',
        green: 'bg-green-100 text-green-700',
        red: 'bg-red-100 text-red-700',
        amber: 'bg-amber-100 text-amber-700',
    };
    return <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${colors[color]}`}>{children}</span>;
};

const StatCard = ({ label, value, sub, danger }) => (
    <div className={`bg-white rounded-2xl p-5 border ${danger ? 'border-red-300' : 'border-gray-200'}`}>
        <p className="text-xs uppercase tracking-widest text-gray-500 font-bold">{label}</p>
        <p className={`text-3xl font-bold mt-1 ${danger ? 'text-red-600' : 'text-primary'}`}>{value ?? '-'}</p>
        {sub && <p className="text-xs text-gray-500 mt-1">{sub}</p>}
    </div>
);

const Pager = ({ page, pages, onChange }) =>
    pages > 1 ? (
        <div className="flex items-center justify-end gap-3 mt-4 text-sm">
            <button disabled={page <= 1} onClick={() => onChange(page - 1)}
                className="px-3 py-1 rounded-lg border disabled:opacity-40">Prev</button>
            <span>Page {page} of {pages}</span>
            <button disabled={page >= pages} onClick={() => onChange(page + 1)}
                className="px-3 py-1 rounded-lg border disabled:opacity-40">Next</button>
        </div>
    ) : null;

const TableWrap = ({ children }) => (
    <div className="overflow-x-auto bg-white rounded-2xl border border-gray-200">
        <table className="w-full text-sm text-left">{children}</table>
    </div>
);
const Th = ({ children }) => <th className="px-4 py-3 text-xs uppercase tracking-wider text-gray-500 font-bold whitespace-nowrap">{children}</th>;
const Td = ({ children, className = '' }) => <td className={`px-4 py-3 border-t border-gray-100 ${className}`}>{children}</td>;

const useLoad = (fn, deps) => {
    const [state, setState] = useState({ loading: true, error: '', data: null });
    const load = useCallback(async () => {
        setState((s) => ({ ...s, loading: true, error: '' }));
        try {
            const res = await fn();
            setState({ loading: false, error: '', data: res.data });
        } catch (e) {
            setState({ loading: false, error: e.message, data: null });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);
    useEffect(() => { load(); }, [load]);
    return { ...state, reload: load };
};

const Status = ({ loading, error }) => {
    if (loading) return <p className="text-gray-500 py-6">Loading...</p>;
    if (error) return <p className="text-red-600 py-6">{error}</p>;
    return null;
};

function Overview() {
    const { loading, error, data } = useLoad(() => adminAPI.getStats(), []);
    if (loading || error) return <Status loading={loading} error={error} />;
    const max = Math.max(1, ...data.sosPerDay.map((d) => d.count));
    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Total users" value={data.users.total} sub={`${data.users.new7d} new in 7 days`} />
                <StatCard label="Verified users" value={data.users.verified} sub={`${data.users.deactivated} deactivated`} />
                <StatCard label="Guardians" value={data.guardians.total} sub={`${data.guardians.verified} verified`} />
                <StatCard label="Active SOS" value={data.sos.active} sub={`${data.sos.last24h} in last 24h`} danger={data.sos.active > 0} />
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <p className="font-bold text-primary mb-4">SOS alerts, last 7 days (total ever: {data.sos.total})</p>
                {data.sosPerDay.length === 0 ? (
                    <p className="text-gray-500 text-sm">No SOS alerts in the last 7 days.</p>
                ) : (
                    <div className="flex items-end gap-3 h-40">
                        {data.sosPerDay.map((d) => (
                            <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full">
                                <span className="text-xs font-bold">{d.count}</span>
                                <div className="w-full bg-primary rounded-t" style={{ height: `${(d.count / max) * 100}%`, minHeight: 4 }} />
                                <span className="text-[10px] text-gray-500 mt-1">{d.date.slice(5)}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

function UserDetail({ id, onClose }) {
    const { loading, error, data } = useLoad(() => adminAPI.getUser(id), [id]);
    return (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-white rounded-2xl max-w-xl w-full max-h-[85vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-between items-start mb-4">
                    <h3 className="text-xl font-bold text-primary">User details</h3>
                    <button onClick={onClose} className="text-gray-500 text-xl leading-none">×</button>
                </div>
                <Status loading={loading} error={error} />
                {data && (
                    <div className="space-y-4 text-sm">
                        <div>
                            <p className="font-bold text-base">{data.user.fullName}</p>
                            <p>{data.user.email} · {data.user.phone}</p>
                            <p className="text-gray-500">Joined {fmt(data.user.createdAt)} · Last login {fmt(data.user.lastLogin)}</p>
                        </div>
                        <div>
                            <p className="font-bold mb-1">Guardians ({data.guardians.length})</p>
                            {data.guardians.length === 0 && <p className="text-gray-500">None added.</p>}
                            {data.guardians.map((g) => (
                                <div key={g._id} className="flex justify-between border-t py-1">
                                    <span>{g.guardianName} ({g.relationship}) · {g.guardianEmail || g.guardianPhone}</span>
                                    <Badge color={g.isVerified ? 'green' : 'amber'}>{g.isVerified ? 'Verified' : 'Pending'}</Badge>
                                </div>
                            ))}
                        </div>
                        <div>
                            <p className="font-bold mb-1">Recent SOS ({data.sos.length})</p>
                            {data.sos.length === 0 && <p className="text-gray-500">None.</p>}
                            {data.sos.map((s) => (
                                <div key={s._id} className="flex justify-between border-t py-1">
                                    <span>{fmt(s.triggeredAt)}</span>
                                    <Badge color={s.status === 'triggered' ? 'red' : 'green'}>{s.status}</Badge>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function Users() {
    const [q, setQ] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [openId, setOpenId] = useState(null);
    const [busy, setBusy] = useState(null);
    const [actionError, setActionError] = useState('');
    const { loading, error, data, reload } = useLoad(() => adminAPI.getUsers({ q: search, page }), [search, page]);

    const toggle = async (u) => {
        const verb = u.isActive ? 'deactivate' : 'activate';
        if (!window.confirm(`Are you sure you want to ${verb} ${u.fullName}?`)) return;
        setBusy(u._id); setActionError('');
        try { await adminAPI.setUserStatus(u._id, !u.isActive); await reload(); }
        catch (e) { setActionError(e.message); }
        finally { setBusy(null); }
    };

    return (
        <div>
            <form className="flex gap-2 mb-4" onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(q.trim()); }}>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or phone"
                    className="flex-1 border rounded-xl px-4 py-2 bg-white" />
                <button className="px-5 py-2 bg-primary text-white rounded-xl font-bold text-sm">Search</button>
            </form>
            {actionError && <p className="text-red-600 mb-2">{actionError}</p>}
            <Status loading={loading} error={error} />
            {data && (
                <>
                    <TableWrap>
                        <thead><tr><Th>Name</Th><Th>Contact</Th><Th>Verified</Th><Th>Guardians</Th><Th>SOS</Th><Th>Joined</Th><Th>Status</Th><Th> </Th></tr></thead>
                        <tbody>
                            {data.items.map((u) => (
                                <tr key={u._id}>
                                    <Td><button className="font-bold text-primary hover:underline" onClick={() => setOpenId(u._id)}>{u.fullName}</button>
                                        {u.role === 'admin' && <span className="ml-2"><Badge color="amber">admin</Badge></span>}</Td>
                                    <Td>{u.email}<br /><span className="text-gray-500">{u.phone}</span></Td>
                                    <Td><Badge color={u.isEmailVerified ? 'green' : 'amber'}>{u.isEmailVerified ? 'Yes' : 'No'}</Badge></Td>
                                    <Td>{u.guardianCount}</Td>
                                    <Td>{u.sosCount}</Td>
                                    <Td className="whitespace-nowrap">{fmt(u.createdAt)}</Td>
                                    <Td><Badge color={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Deactivated'}</Badge></Td>
                                    <Td>
                                        {u.role !== 'admin' && (
                                            <button disabled={busy === u._id} onClick={() => toggle(u)}
                                                className="text-xs font-bold underline disabled:opacity-40">
                                                {u.isActive ? 'Deactivate' : 'Activate'}
                                            </button>
                                        )}
                                    </Td>
                                </tr>
                            ))}
                            {data.items.length === 0 && <tr><Td>No users found.</Td></tr>}
                        </tbody>
                    </TableWrap>
                    <Pager page={data.page} pages={data.pages} onChange={setPage} />
                </>
            )}
            {openId && <UserDetail id={openId} onClose={() => setOpenId(null)} />}
        </div>
    );
}

function SOSAlerts() {
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [busy, setBusy] = useState(null);
    const [actionError, setActionError] = useState('');
    const { loading, error, data, reload } = useLoad(() => adminAPI.getSOS({ status, page }), [status, page]);

    const resolve = async (id) => {
        if (!window.confirm('Mark this SOS as resolved?')) return;
        setBusy(id); setActionError('');
        try { await adminAPI.resolveSOS(id); await reload(); }
        catch (e) { setActionError(e.message); }
        finally { setBusy(null); }
    };

    return (
        <div>
            <div className="flex gap-2 mb-4">
                {[['', 'All'], ['triggered', 'Active'], ['resolved', 'Resolved']].map(([v, label]) => (
                    <button key={v} onClick={() => { setStatus(v); setPage(1); }}
                        className={`px-4 py-1.5 rounded-full text-sm font-bold border ${status === v ? 'bg-primary text-white border-primary' : 'bg-white'}`}>
                        {label}
                    </button>
                ))}
            </div>
            {actionError && <p className="text-red-600 mb-2">{actionError}</p>}
            <Status loading={loading} error={error} />
            {data && (
                <>
                    <TableWrap>
                        <thead><tr><Th>User</Th><Th>Time</Th><Th>Location</Th><Th>Guardians emailed</Th><Th>Status</Th><Th> </Th></tr></thead>
                        <tbody>
                            {data.items.map((s) => (
                                <tr key={s._id}>
                                    <Td>{s.user ? <>{s.user.fullName}<br /><span className="text-gray-500">{s.user.phone}</span></> : <span className="text-gray-400">deleted user</span>}</Td>
                                    <Td className="whitespace-nowrap">{fmt(s.triggeredAt)}</Td>
                                    <Td><a className="text-primary underline" href={s.mapsLink} target="_blank" rel="noreferrer">Open map</a></Td>
                                    <Td>{s.guardiansNotified}</Td>
                                    <Td><Badge color={s.status === 'triggered' ? 'red' : 'green'}>{s.status === 'triggered' ? 'Active' : 'Resolved'}</Badge></Td>
                                    <Td>{s.status === 'triggered' && (
                                        <button disabled={busy === s._id} onClick={() => resolve(s._id)} className="text-xs font-bold underline disabled:opacity-40">Resolve</button>
                                    )}</Td>
                                </tr>
                            ))}
                            {data.items.length === 0 && <tr><Td>No SOS records.</Td></tr>}
                        </tbody>
                    </TableWrap>
                    <Pager page={data.page} pages={data.pages} onChange={setPage} />
                </>
            )}
        </div>
    );
}

function ActivityLog() {
    const [action, setAction] = useState('');
    const [page, setPage] = useState(1);
    const { loading, error, data } = useLoad(() => adminAPI.getActivities({ action, page }), [action, page]);
    return (
        <div>
            <select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} className="border rounded-xl px-3 py-2 bg-white mb-4">
                <option value="">All actions</option>
                {['login', 'logout', 'map_opened', 'sos_triggered', 'admin_action'].map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <Status loading={loading} error={error} />
            {data && (
                <>
                    <TableWrap>
                        <thead><tr><Th>Time</Th><Th>User</Th><Th>Action</Th><Th>Result</Th></tr></thead>
                        <tbody>
                            {data.items.map((a) => (
                                <tr key={a._id}>
                                    <Td className="whitespace-nowrap">{fmt(a.timestamp)}</Td>
                                    <Td>{a.userId?.fullName || <span className="text-gray-400">deleted user</span>}</Td>
                                    <Td>{a.action}</Td>
                                    <Td><Badge color={a.status === 'success' ? 'green' : 'red'}>{a.status}</Badge></Td>
                                </tr>
                            ))}
                            {data.items.length === 0 && <tr><Td>No activity.</Td></tr>}
                        </tbody>
                    </TableWrap>
                    <Pager page={data.page} pages={data.pages} onChange={setPage} />
                </>
            )}
        </div>
    );
}

export default function AdminPage() {
    const [tab, setTab] = useState(TABS[0]);
    return (
        <div className="w-full max-w-6xl mx-auto px-4 py-8">
            <h1 className="text-3xl font-bold text-primary mb-1">Admin Dashboard</h1>
            <p className="text-sm text-gray-500 mb-6">Contains personal and location data. Access is restricted to admins.</p>
            <div className="flex gap-2 mb-6 overflow-x-auto">
                {TABS.map((t) => (
                    <button key={t} onClick={() => setTab(t)}
                        className={`px-5 py-2 rounded-xl font-bold text-sm whitespace-nowrap ${tab === t ? 'bg-primary text-white' : 'bg-white border text-primary'}`}>
                        {t}
                    </button>
                ))}
            </div>
            {tab === 'Overview' && <Overview />}
            {tab === 'Users' && <Users />}
            {tab === 'SOS Alerts' && <SOSAlerts />}
            {tab === 'Activity' && <ActivityLog />}
        </div>
    );
}
