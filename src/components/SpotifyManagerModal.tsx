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
  Copy,
  Check,
  Settings2,
  Play,
  KeyRound,
  Radio,
} from 'lucide-react';
import { generateRandomString, generateCodeChallenge } from '../lib/pkce.js';
import { LiquidGlassSheet } from './ui/LiquidGlassSheet.js';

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
      } else if (spotifyStatus?.users?.[myIdentity]?.connected) {
        setErrorMsg(data.error || 'Could not fetch Spotify devices');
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

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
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
    <LiquidGlassSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Spotify Connect"
      subtitle="Dual Web API synchronization"
      variant="sheet"
      headerActions={
        <button
          type="button"
          onClick={() => setShowConfig(!showConfig)}
          aria-label="Spotify developer settings"
          className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full liquid-glass-inner glass-press flex items-center justify-center text-white/70 hover:text-white/95 cursor-pointer"
        >
          <Settings2 className="w-4 h-4 stroke-[1.75]" />
        </button>
      }
    >
      <div className="space-y-4 pb-2">
        {errorMsg && (
          <div className="p-3.5 rounded-[18px] bg-rose-500/15 text-[12px] text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successNotice && (
          <div className="liquid-glass-inner p-3.5 rounded-[18px] text-[12px] text-white/90 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
            <span>{successNotice}</span>
          </div>
        )}

        {showConfig && (
          <form onSubmit={handleSaveConfig} className="liquid-glass-inner p-4 rounded-[22px] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[12px] font-medium text-white/92">
                <KeyRound className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Spotify Developer Settings</span>
              </div>
              <button
                type="button"
                onClick={() => setShowConfig(false)}
                className="text-[12px] text-white/55 hover:text-white/92 cursor-pointer"
              >
                Hide
              </button>
            </div>

            <p className="text-[12px] text-white/58 leading-relaxed">
              Create an app in the{' '}
              <a
                href="https://developer.spotify.com/dashboard"
                target="_blank"
                rel="noreferrer"
                className="underline"
                style={{ color: 'var(--accent)' }}
              >
                Spotify Developer Dashboard
              </a>{' '}
              and add this Redirect URI.
            </p>

            <div>
              <label className="type-micro block mb-1.5">Redirect URI</label>
              <div className="flex items-center gap-2 p-2.5 bg-black/30 rounded-[16px]">
                <code className="text-[11px] flex-1 truncate select-all" style={{ color: 'var(--accent)' }}>
                  {redirectUri}
                </code>
                <button
                  type="button"
                  onClick={handleCopyRedirect}
                  className="liquid-glass-inner glass-press px-3 py-1.5 rounded-full text-[11px] font-medium text-white/88 flex items-center gap-1 cursor-pointer"
                >
                  {copiedRedirect ? (
                    <>
                      <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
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
              <label className="type-micro block mb-1.5">Spotify Client ID</label>
              <input
                type="text"
                value={customClientId}
                onChange={(e) => setCustomClientId(e.target.value)}
                placeholder="e.g. 7d8f9a0c1b2e3d4f5a6b..."
                className="w-full px-3.5 py-2.5 bg-black/30 rounded-[14px] text-[12px] text-white/94 placeholder:text-white/38"
              />
            </div>

            <div>
              <label className="type-micro block mb-1.5">Client Secret (Optional)</label>
              <input
                type="password"
                value={customClientSecret}
                onChange={(e) => setCustomClientSecret(e.target.value)}
                placeholder="Optional client secret"
                className="w-full px-3.5 py-2.5 bg-black/30 rounded-[14px] text-[12px] text-white/94 placeholder:text-white/38"
              />
            </div>

            <button
              type="submit"
              disabled={savingConfig || !customClientId.trim()}
              className="glass-press w-full py-2.5 px-4 rounded-full font-medium text-[12px] disabled:opacity-40 cursor-pointer"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              {savingConfig ? 'Saving...' : 'Save Spotify Credentials'}
            </button>
          </form>
        )}

        {/* Dual Accounts Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="type-micro">{myIdentity} (You)</span>
              {isConnected ? (
                <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] text-white/44">Disconnected</span>
              )}
            </div>

            {isConnected ? (
              <div className="space-y-1">
                <div className="text-[13px] font-medium text-white/94 truncate">{myUserData?.displayName}</div>
                <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
                  {myUserData?.isPremium ? 'Spotify Premium' : 'Free Account'}
                </div>
                {myUserData?.deviceName && (
                  <div className="text-[11px] text-white/52 truncate">Target: {myUserData.deviceName}</div>
                )}
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleStartOAuth}
                    className="text-[11px] underline cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    Re-login
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="text-[11px] text-rose-300 hover:text-rose-200 flex items-center gap-1 cursor-pointer"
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
                className="glass-press w-full mt-1 py-2.5 px-4 rounded-full font-medium text-[12px] flex items-center justify-center gap-1.5 cursor-pointer"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-ink)',
                }}
              >
                <span>{isConnecting ? 'Opening Spotify...' : 'Connect in Web'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="type-micro">{partnerIdentity} (Partner)</span>
              {partnerUserData?.connected ? (
                <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="text-[11px] text-white/44">Awaiting login</span>
              )}
            </div>

            {partnerUserData?.connected ? (
              <div className="space-y-1">
                <div className="text-[13px] font-medium text-white/94 truncate">
                  {partnerUserData.displayName}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--accent)' }}>
                  {partnerUserData.isPremium ? 'Spotify Premium' : 'Free Account'}
                </div>
                {partnerUserData.deviceName && (
                  <div className="text-[11px] text-white/52 truncate">Target: {partnerUserData.deviceName}</div>
                )}
              </div>
            ) : (
              <p className="text-[12px] text-white/52 leading-relaxed">
                Have your partner open the link on their phone and tap &ldquo;Connect in Web&rdquo;.
              </p>
            )}
          </div>
        </div>

        {/* Target Device Picker */}
        {isConnected && (
          <div className="liquid-glass-inner p-4 rounded-[22px] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-white/92">
                <Radio className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Your Active Playback Device</span>
              </div>
              <button
                type="button"
                onClick={fetchDevices}
                disabled={loadingDevices}
                className="flex items-center gap-1 text-[11px] disabled:opacity-50 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <RefreshCw className={`w-3 h-3 ${loadingDevices ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {devices.length === 0 ? (
              <div className="p-3 bg-black/25 rounded-[16px] text-[12px] text-white/58 space-y-1">
                <p className="font-medium text-white/82">No active Spotify device found</p>
                <p>Open Spotify on your phone, play any song for 1 second, then tap Refresh.</p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto thin-scroll">
                {devices.map((dev) => {
                  const selected = myUserData?.deviceId === dev.id;
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      onClick={() => handleSelectDevice(dev.id, dev.name)}
                      className="glass-press w-full flex items-center justify-between p-2.5 rounded-[16px] text-left transition cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'rgba(255, 255, 255, 0.04)',
                      }}
                    >
                      <div className="flex items-center gap-2.5">
                        {dev.type === 'Smartphone' ? (
                          <Smartphone className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                        ) : (
                          <Laptop className="w-4 h-4 text-white/54" />
                        )}
                        <div>
                          <div className="text-[12px] font-medium text-white/92">{dev.name}</div>
                          <div className="text-[11px] text-white/48 capitalize">{dev.type}</div>
                        </div>
                      </div>
                      {selected && (
                        <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                          Selected
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Track Search */}
        {isConnected && (
          <div className="space-y-3">
            <form onSubmit={handleSearch} className="space-y-2">
              <label className="type-micro block">Search Spotify &amp; Play Synchronized</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-white/42 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search song title or artist..."
                    className="liquid-glass-inner w-full pl-10 pr-3.5 py-2.5 min-h-[42px] rounded-full text-[13px] text-white/94 placeholder:text-white/40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  className="liquid-glass-inner glass-press px-4 py-2 rounded-full text-[12px] font-medium text-white/90 disabled:opacity-40 cursor-pointer"
                >
                  {isSearching ? '...' : 'Search'}
                </button>
              </div>
            </form>

            {searchResults.length > 0 && (
              <div className="max-h-48 overflow-y-auto thin-scroll space-y-1.5 pr-1">
                {searchResults.map((track) => (
                  <div
                    key={track.id}
                    className="liquid-glass-inner flex items-center justify-between gap-3 p-2.5 rounded-[18px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {track.album?.images?.[2]?.url && track.album.images[2].url.trim() !== '' ? (
                        <img
                          src={track.album.images[2].url}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-[10px] object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-[10px] bg-white/[0.06] flex items-center justify-center shrink-0">
                          <Music2 className="w-4 h-4 text-white/45" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-white/94 truncate">{track.name}</div>
                        <div className="text-[11px] text-white/52 truncate">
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
                      className="glass-press px-3 py-1.5 rounded-full font-medium text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
                      style={{
                        background: 'var(--accent)',
                        color: 'var(--accent-ink)',
                      }}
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

        <button
          type="button"
          onClick={() => {
            onSwitchToTestSource();
            onClose();
          }}
          className="liquid-glass-inner glass-press w-full py-3 px-4 rounded-full text-[12px] font-medium text-white/70 hover:text-white/94 text-center cursor-pointer"
        >
          Switch back to Native Web Audio
        </button>
      </div>
    </LiquidGlassSheet>
  );
};
