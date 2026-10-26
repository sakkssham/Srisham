/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { UserIdentity, TrackMetadata } from '../lib/session-state.js';
import {
  Music2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Laptop,
  Smartphone,
  ExternalLink,
  LogOut,
  X,
  Copy,
  Check,
  Settings2,
  Play,
  KeyRound,
  Radio,
} from 'lucide-react';
import { generateRandomString, generateCodeChallenge } from '../lib/pkce.js';

interface SpotifyManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  myIdentity: UserIdentity;
  onSelectTrack: (track: TrackMetadata) => void;
  onSwitchToTestSource: () => void;
}

export const SpotifyManagerModal: React.FC<SpotifyManagerModalProps> = ({
  isOpen,
  onClose,
  myIdentity,
  onSelectTrack,
  onSwitchToTestSource,
}) => {
  const [spotifyStatus, setSpotifyStatus] = useState<any>(null);
  const [devices, setDevices] = useState<any[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // In-app credentials configuration
  const [showConfig, setShowConfig] = useState(false);
  const [customClientId, setCustomClientId] = useState('');
  const [customClientSecret, setCustomClientSecret] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);

  const redirectUri = typeof window !== 'undefined' ? `${window.location.origin}/auth/spotify/callback` : '';

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/spotify/status');
      const data = await res.json();
      setSpotifyStatus(data);
      if (data.clientId && !customClientId) {
        setCustomClientId(data.clientId);
      }
    } catch (e) {
      console.warn('Failed to fetch Spotify status:', e);
    }
  };

  const fetchDevices = async () => {
    setLoadingDevices(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/spotify/devices?identity=${myIdentity}`);
      const data = await res.json();
      if (res.ok) {
        setDevices(data.devices || []);
      } else {
        // If not connected or error, only show message if connected
        if (spotifyStatus?.users?.[myIdentity]?.connected) {
          setErrorMsg(data.error || 'Could not fetch Spotify devices');
        }
      }
    } catch (e: any) {
      console.warn('Failed connecting to server for devices:', e);
    } finally {
      setLoadingDevices(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchStatus();
      fetchDevices();
    }
  }, [isOpen, myIdentity]);

  // Listen for popup callback message (per oauth-integration skill)
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      // Validate origin is from AI Studio preview or localhost
      const origin = event.origin;
      if (
        origin !== window.location.origin &&
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost')
      ) {
        return;
      }

      if (event.data?.type === 'SPOTIFY_AUTH_CALLBACK') {
        const { code, state, error } = event.data;
        if (error) {
          setErrorMsg(`Spotify authorization failed: ${error}`);
          setIsConnecting(false);
          return;
        }

        if (code && state) {
          setIsConnecting(true);
          setErrorMsg(null);
          try {
            const callbackRes = await fetch('/api/spotify/callback', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code, state, redirectUri }),
            });
            const callbackData = await callbackRes.json();
            if (callbackRes.ok && callbackData.success) {
              setSuccessNotice(`Spotify connected as ${callbackData.displayName || myIdentity}!`);
              await fetchStatus();
              await fetchDevices();
            } else {
              setErrorMsg(callbackData.error || 'Failed exchanging Spotify token');
            }
          } catch (err: any) {
            setErrorMsg(err.message || 'Error connecting to Spotify');
          } finally {
            setIsConnecting(false);
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [myIdentity, redirectUri]);

  if (!isOpen) return null;

  const myUserData = spotifyStatus?.users?.[myIdentity];
  const partnerIdentity: UserIdentity = myIdentity === 'SAKSHAM' ? 'HER' : 'SAKSHAM';
  const partnerUserData = spotifyStatus?.users?.[partnerIdentity];
  const isConnected = Boolean(myUserData?.connected);
  const isConfigured = Boolean(spotifyStatus?.configured);

  const handleCopyRedirect = () => {
    navigator.clipboard.writeText(redirectUri);
    setCopiedRedirect(true);
    setTimeout(() => setCopiedRedirect(false), 2000);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customClientId.trim()) {
      setErrorMsg('Please enter a valid Spotify Client ID');
      return;
    }

    setSavingConfig(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/spotify/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: customClientId.trim(),
          clientSecret: customClientSecret.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessNotice('Spotify Client ID saved successfully!');
        setShowConfig(false);
        fetchStatus();
      } else {
        setErrorMsg(data.error || 'Failed saving configuration');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed connecting to server');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleStartOAuth = async () => {
    if (!isConfigured) {
      setShowConfig(true);
      setErrorMsg('Please configure your Spotify Client ID first (free at developer.spotify.com).');
      return;
    }

    setIsConnecting(true);
    setErrorMsg(null);
    setSuccessNotice(null);

    try {
      const verifier = generateRandomString(64);
      const challenge = await generateCodeChallenge(verifier);
      const state = generateRandomString(32);

      // Register PKCE with server
      await fetch('/api/spotify/pkce/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state, verifier, identity: myIdentity }),
      });

      const scopes = [
        'user-read-playback-state',
        'user-modify-playback-state',
        'user-read-currently-playing',
        'streaming',
      ].join(' ');

      const authUrl = `https://accounts.spotify.com/authorize?client_id=${encodeURIComponent(
        spotifyStatus.clientId
      )}&response_type=code&redirect_uri=${encodeURIComponent(
        redirectUri
      )}&scope=${encodeURIComponent(scopes)}&code_challenge_method=S256&code_challenge=${encodeURIComponent(
        challenge
      )}&state=${encodeURIComponent(state)}`;

      // Skill: oauth-integration constraint -> open OAuth provider directly in popup!
      const authWindow = window.open(
        authUrl,
        'spotify_oauth_popup',
        'width=540,height=720,menubar=no,toolbar=no'
      );

      if (!authWindow) {
        setErrorMsg('Pop-up was blocked. Please allow popups for this site to log in with Spotify.');
        setIsConnecting(false);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed starting Spotify authorization');
      setIsConnecting(false);
    }
  };

  const handleSelectDevice = async (deviceId: string, deviceName: string) => {
    try {
      const res = await fetch('/api/spotify/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity: myIdentity, deviceId, deviceName }),
      });
      if (res.ok) {
        fetchStatus();
        fetchDevices();
      }
    } catch (e) {
      console.warn('Failed selecting device:', e);
    }
  };

  const handleDisconnect = async () => {
    try {
      await fetch('/api/spotify/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity: myIdentity }),
      });
      fetchStatus();
    } catch (e) {
      console.warn('Failed disconnecting Spotify:', e);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/spotify/search?identity=${myIdentity}&q=${encodeURIComponent(searchQuery)}`
      );
      const data = await res.json();
      if (res.ok) {
        setSearchResults(data.tracks || []);
      } else {
        setErrorMsg(data.error || 'Search failed');
      }
    } catch (e: any) {
      setErrorMsg(e.message || 'Search request failed');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-neutral-950/90 backdrop-blur-md">
      <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 text-neutral-100 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400">
              <Music2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">Spotify In-Web Control</h2>
              <p className="text-[11px] text-neutral-400">
                Official Web API &amp; Spotify Connect Dual Sync
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowConfig(!showConfig)}
              className="p-1.5 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-800 transition"
              title="Spotify Developer Settings"
            >
              <Settings2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Notices */}
        {errorMsg && (
          <div className="p-3 bg-rose-950/60 border border-rose-800/60 rounded-xl text-xs text-rose-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successNotice && (
          <div className="p-3 bg-emerald-950/60 border border-emerald-800/60 rounded-xl text-xs text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{successNotice}</span>
          </div>
        )}

        {/* Developer Credentials Configuration Panel */}
        {showConfig && (
          <form
            onSubmit={handleSaveConfig}
            className="p-4 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <span>Spotify Developer Settings</span>
              </div>
              <button
                type="button"
                onClick={() => setShowConfig(false)}
                className="text-xs text-neutral-400 hover:text-white"
              >
                Hide
              </button>
            </div>

            <p className="text-[11px] text-neutral-400 leading-relaxed">
              To connect Spotify in-web, create a free app in your{' '}
              <a
                href="https://developer.spotify.com/dashboard"
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 underline hover:text-emerald-300"
              >
                Spotify Developer Dashboard
              </a>{' '}
              and add the exact Redirect URI below.
            </p>

            <div>
              <label className="block text-[10px] font-semibold text-neutral-400 uppercase tracking-wide mb-1">
                Redirect URI (Add to Spotify Dashboard)
              </label>
              <div className="flex items-center gap-1.5 p-2 bg-neutral-900 border border-neutral-800 rounded-xl">
                <code className="text-[11px] text-emerald-300 flex-1 truncate select-all">
                  {redirectUri}
                </code>
                <button
                  type="button"
                  onClick={handleCopyRedirect}
                  className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-semibold flex items-center gap-1 transition"
                >
                  {copiedRedirect ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-neutral-400 uppercase tracking-wide mb-1">
                Spotify Client ID
              </label>
              <input
                type="text"
                value={customClientId}
                onChange={(e) => setCustomClientId(e.target.value)}
                placeholder="e.g. 7d8f9a0c1b2e3d4f5a6b..."
                className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-neutral-400 uppercase tracking-wide mb-1">
                Client Secret (Optional, for auto-refresh)
              </label>
              <input
                type="password"
                value={customClientSecret}
                onChange={(e) => setCustomClientSecret(e.target.value)}
                placeholder="Optional client secret"
                className="w-full px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <button
              type="submit"
              disabled={savingConfig || !customClientId.trim()}
              className="w-full py-2 px-3 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-xs rounded-xl shadow transition disabled:opacity-40"
            >
              {savingConfig ? 'Saving...' : 'Save Spotify Credentials'}
            </button>
          </form>
        )}

        {/* Dual Accounts Status Card */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* My Account */}
          <div className="bg-neutral-950/70 p-3.5 rounded-2xl border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                {myIdentity} (You)
              </span>
              {isConnected ? (
                <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] text-neutral-500">Disconnected</span>
              )}
            </div>

            {isConnected ? (
              <div className="space-y-1">
                <div className="text-xs font-bold text-white truncate">{myUserData?.displayName}</div>
                <div className="text-[10px] text-emerald-400/90 font-medium">
                  {myUserData?.isPremium ? 'Spotify Premium' : 'Free Account'}
                </div>
                {myUserData?.deviceName && (
                  <div className="text-[10px] text-neutral-400 truncate">
                    Target: {myUserData.deviceName}
                  </div>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleStartOAuth}
                    className="text-[10px] text-emerald-400 underline hover:text-emerald-300"
                  >
                    Re-login
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-0.5"
                  >
                    <LogOut className="w-3 h-3" /> Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartOAuth}
                disabled={isConnecting}
                className="w-full mt-1 py-2 px-3 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-[11px] rounded-xl transition flex items-center justify-center gap-1.5"
              >
                <span>{isConnecting ? 'Opening Spotify...' : 'Connect in Web'}</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Partner Account */}
          <div className="bg-neutral-950/70 p-3.5 rounded-2xl border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                {partnerIdentity} (Partner)
              </span>
              {partnerUserData?.connected ? (
                <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] text-neutral-500">Awaiting login</span>
              )}
            </div>

            {partnerUserData?.connected ? (
              <div className="space-y-1">
                <div className="text-xs font-bold text-white truncate">
                  {partnerUserData.displayName}
                </div>
                <div className="text-[10px] text-emerald-400/90 font-medium">
                  {partnerUserData.isPremium ? 'Spotify Premium' : 'Free Account'}
                </div>
                {partnerUserData.deviceName && (
                  <div className="text-[10px] text-neutral-400 truncate">
                    Target: {partnerUserData.deviceName}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-neutral-400 leading-tight">
                Have your partner open the link on her phone and tap &ldquo;Connect in Web&rdquo;.
              </p>
            )}
          </div>
        </div>

        {/* Target Device Picker */}
        {isConnected && (
          <div className="bg-neutral-950/70 p-3.5 rounded-2xl border border-neutral-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                <span>Your Active Playback Device</span>
              </div>
              <button
                type="button"
                onClick={fetchDevices}
                disabled={loadingDevices}
                className="flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${loadingDevices ? 'animate-spin' : ''}`} />
                <span>Refresh Devices</span>
              </button>
            </div>

            {devices.length === 0 ? (
              <div className="p-2.5 bg-neutral-900 rounded-xl text-[11px] text-neutral-400 space-y-1">
                <p className="font-semibold text-neutral-300">No active Spotify device found</p>
                <p>
                  Open the Spotify app on your phone (Android or iPhone), play any song for 1 second, then tap &ldquo;Refresh Devices&rdquo; above.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {devices.map((dev) => (
                  <button
                    key={dev.id}
                    type="button"
                    onClick={() => handleSelectDevice(dev.id, dev.name)}
                    className={`w-full flex items-center justify-between p-2 rounded-xl border text-left transition ${
                      myUserData?.deviceId === dev.id
                        ? 'border-emerald-500/80 bg-emerald-950/40 text-emerald-200'
                        : 'border-neutral-800 bg-neutral-900/60 text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {dev.type === 'Smartphone' ? (
                        <Smartphone className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Laptop className="w-4 h-4 text-neutral-400" />
                      )}
                      <div>
                        <div className="text-xs font-semibold">{dev.name}</div>
                        <div className="text-[10px] text-neutral-400 capitalize">{dev.type}</div>
                      </div>
                    </div>
                    {myUserData?.deviceId === dev.id && (
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800">
                        Selected
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Track Search & Direct Broadcast */}
        {isConnected && (
          <div className="space-y-2.5">
            <form onSubmit={handleSearch} className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-neutral-400 uppercase tracking-wide">
                Search Spotify &amp; Play Synchronized
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search song title or artist..."
                    className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  className="px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl text-xs font-semibold transition disabled:opacity-40"
                >
                  {isSearching ? '...' : 'Search'}
                </button>
              </div>
            </form>

            {searchResults.length > 0 && (
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {searchResults.map((track) => (
                  <div
                    key={track.id}
                    className="flex items-center justify-between gap-3 p-2 rounded-xl bg-neutral-950/70 border border-neutral-800 hover:border-emerald-500/50 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {track.album?.images?.[2]?.url ? (
                        <img
                          src={track.album.images[2].url}
                          alt=""
                          className="w-9 h-9 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-neutral-800 flex items-center justify-center shrink-0">
                          <Music2 className="w-4 h-4 text-neutral-500" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{track.name}</div>
                        <div className="text-[10px] text-neutral-400 truncate">
                          {track.artists.map((a: any) => a.name).join(', ')}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectTrack({
                          id: track.id,
                          title: track.name,
                          artist: track.artists.map((a: any) => a.name).join(', '),
                          durationMs: track.duration_ms,
                          albumArtUrl: track.album?.images?.[0]?.url,
                          sourceType: 'spotify',
                          spotifyUri: track.uri,
                        });
                        onClose();
                      }}
                      className="px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-bold text-[11px] rounded-lg flex items-center gap-1 shrink-0 transition"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play Both</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-2 border-t border-neutral-800 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              onSwitchToTestSource();
              onClose();
            }}
            className="w-full py-2 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-[11px] font-medium text-neutral-300 transition text-center"
          >
            Switch back to Native Web Audio / High-Precision Test Tone
          </button>
        </div>
      </div>
    </div>
  );
};
