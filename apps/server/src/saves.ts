import { mkdir, readFile, rename, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { saveSchema } from '@fx/contracts';
import { SimulationError } from '@fx/simulation';
import type { GameSave } from './session';

const compress = promisify(gzip);
const expand = promisify(gunzip);

export class SaveStore {
  constructor(private directory = fileURLToPath(new URL('../../../.fx-saves/', import.meta.url))) {}
  private path(key: string) {
    return join(this.directory, saveSchema.parse({ key }).key + '.json.gz');
  }

  async put(key: string, game: GameSave) {
    const target = this.path(key);
    const temp = target + '.' + randomUUID() + '.tmp';
    try {
      const data = await compress(JSON.stringify(game), { level: 1 });
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      await writeFile(temp, data, { flag: 'wx', mode: 0o600 });
      await rename(temp, target);
    } catch {
      await unlink(temp).catch(() => {});
      throw new SimulationError('写入存档失败，请检查服务器磁盘空间和权限');
    }
  }

  async get(key: string): Promise<GameSave> {
    const path = this.path(key);
    try {
      const saved = JSON.parse((await expand(await readFile(path))).toString());
      if (saved?.version === 1 && saved.info?.pair && saved.world?.pairs?.includes(saved.info.pair))
        return saved;
    } catch {
      /* Missing and damaged saves both leave the current game intact. */
    }
    throw new SimulationError('存档不存在、已损坏或版本不兼容');
  }
}
