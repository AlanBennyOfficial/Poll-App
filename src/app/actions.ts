'use server'

import os from 'os';

export async function getLocalIp() {
    const nets = os.networkInterfaces();

    // Explicitly check for Wi-Fi interface (Windows typical name)
    const wifi = nets['Wi-Fi'];
    if (wifi) {
        for (const net of wifi) {
            if (net.family === 'IPv4' && !net.internal) {
                return net.address;
            }
        }
    }

    // Priorities: 192.168.* -> 10.* -> 172.16-31.* -> Other non-local
    // Skip virtuals, dockers, wsl adapters entirely
    const isValidAdapter = (name: string) => !['veth', 'docker', 'virtual', 'wsl', 'loopback', 'hyper-v', 'vmware', 'vmnet'].some(bad => name.toLowerCase().includes(bad));

    for (const name of Object.keys(nets)) {
        if (!isValidAdapter(name)) continue;
        for (const net of nets[name] || []) {
            if (net.family === 'IPv4' && !net.internal && net.address.startsWith('192.168.')) {
                return net.address;
            }
        }
    }
    for (const name of Object.keys(nets)) {
        if (!isValidAdapter(name)) continue;
        for (const net of nets[name] || []) {
            if (net.family === 'IPv4' && !net.internal && net.address.startsWith('10.')) {
                return net.address;
            }
        }
    }
    for (const name of Object.keys(nets)) {
        if (!isValidAdapter(name)) continue;
        for (const net of nets[name] || []) {
            if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
                return net.address;
            }
        }
    }

    return '10.171.45.252'; // Hardcoded fallback exactly to your IP just in case!
}
