// CR-054: a package of the app as the runner takes it (runner 2.7): a tar in gzip with `agentico.json` at its root,
// and the canonical digest of its files — sha256 of the sorted lines `<path>\0<sha256 of the file>\n`, the same the
// runner computes, whatever archive carried them. Web APIs only (CompressionStream, crypto.subtle): it runs where the
// server of the app runs.
import { packageFiles, type AppPackage } from '../domain/runnerPackages';

const BLOCK = 512;
const encoder = new TextEncoder();

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
const bytesOf = (data: string | Uint8Array) => (typeof data === 'string' ? encoder.encode(data) : data);

function write(block: Uint8Array, text: string, offset: number, length: number) {
    block.set(encoder.encode(text).subarray(0, length), offset);
}

function header(path: string, size: number, type: '0' | '5'): Uint8Array {
    const block = new Uint8Array(BLOCK);
    let name = path;
    let prefix = '';
    if (encoder.encode(name).length > 100) {
        const cut = name.lastIndexOf('/', name.length - 2);
        prefix = name.slice(0, cut);
        name = name.slice(cut + 1);
        if (cut <= 0 || encoder.encode(name).length > 100 || encoder.encode(prefix).length > 155) throw new Error(`a path too long for the package: ${path}`);
    }
    write(block, name, 0, 100);
    write(block, `${(type === '5' ? 0o755 : 0o644).toString(8).padStart(7, '0')}\0`, 100, 8);
    write(block, '0000000\0', 108, 8);
    write(block, '0000000\0', 116, 8);
    write(block, `${size.toString(8).padStart(11, '0')}\0`, 124, 12);
    write(block, '00000000000\0', 136, 12);
    write(block, '        ', 148, 8);
    write(block, type, 156, 1);
    write(block, 'ustar\0', 257, 6);
    write(block, '00', 263, 2);
    write(block, prefix, 345, 155);
    const sum = block.reduce((total, byte) => total + byte, 0);
    write(block, `${sum.toString(8).padStart(6, '0')}\0 `, 148, 8);
    return block;
}

/** A tar of these files, with their folders. */
export function tarOf(files: Array<{ path: string; data: Uint8Array }>): Uint8Array {
    const parts: Uint8Array[] = [];
    const folders = new Set<string>();
    for (const file of files) {
        const segments = file.path.split('/');
        for (let index = 1; index < segments.length; index += 1) folders.add(segments.slice(0, index).join('/'));
    }
    for (const folder of [...folders].sort()) parts.push(header(`${folder}/`, 0, '5'));
    for (const file of files) {
        parts.push(header(file.path, file.data.length, '0'), file.data);
        const pad = (BLOCK - (file.data.length % BLOCK)) % BLOCK;
        if (pad) parts.push(new Uint8Array(pad));
    }
    parts.push(new Uint8Array(BLOCK * 2));
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        out.set(part, offset);
        offset += part.length;
    }
    return out;
}

async function gzip(data: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The canonical digest of the files of a package (`sha256:<hex>`). */
export async function digestOf(files: Array<{ path: string; data: Uint8Array }>): Promise<string> {
    const lines = await Promise.all(files.map(async (file) => `${file.path}\0${hex(await crypto.subtle.digest('SHA-256', file.data as BufferSource))}\n`));
    return `sha256:${hex(await crypto.subtle.digest('SHA-256', encoder.encode(lines.sort().join(''))))}`;
}

/** A package of the app as the runner takes it: the archive and its digest. */
export async function packPackage(pkg: AppPackage): Promise<{ archive: Uint8Array; digest: string }> {
    const files = packageFiles(pkg).map((file) => ({ path: file.path, data: bytesOf(file.data) }));
    return { archive: await gzip(tarOf(files)), digest: await digestOf(files) };
}
