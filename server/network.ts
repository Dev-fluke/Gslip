import os from 'node:os';
import QRCode from 'qrcode';

export interface NetworkInfo {
  lanIp: string;
  allIps: string[];
  desktopUrl: string;
  mobileUrl: string;
  qrDataUrl: string;
}

export function getLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const preferred: string[] = [];
  const fallback: string[] = [];

  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('vethernet') ||
      lowerName.includes('wsl') ||
      lowerName.includes('docker') ||
      lowerName.includes('vmware') ||
      lowerName.includes('virtualbox') ||
      lowerName.includes('loopback') ||
      lowerName.includes('tailscale');

    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('169.254.')) continue; // APIPA link-local
      if (!isVirtual) {
        preferred.push(addr.address);
      } else {
        fallback.push(addr.address);
      }
    }
  }

  return [...preferred, ...fallback];
}

export async function getNetworkInfo(port: number): Promise<NetworkInfo> {
  const allIps = getLanAddresses();
  const lanIp = allIps[0] || 'localhost';
  const desktopUrl = `http://localhost:${port}`;
  const mobileUrl = `http://${lanIp}:${port}/?mode=mobile`;
  const qrDataUrl = await QRCode.toDataURL(mobileUrl, {
    width: 260,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  return {
    lanIp,
    allIps,
    desktopUrl,
    mobileUrl,
    qrDataUrl,
  };
}
