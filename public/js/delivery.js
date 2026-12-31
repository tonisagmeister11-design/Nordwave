/* Packs the finished website into one ZIP file, right in the browser. */
(() => {
  "use strict";
  const NW = (window.NW = window.NW || {});

  const TABLE = new Uint32Array(256).map((_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  };

  /** entries: [path, Uint8Array][]; stored without compression. */
  const zip = (entries) => {
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const parts = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const [path, data] of entries) {
      const name = new TextEncoder().encode(path);
      const fields = [[0x0800, 2], [0, 2], [time, 2], [date, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
      const header = (signature, before, after) => {
        const all = [[signature, 4], ...before, [20, 2], ...fields, ...after];
        const view = new DataView(new ArrayBuffer(all.reduce((sum, [, size]) => sum + size, 0)));
        let at = 0;
        for (const [value, size] of all) {
          if (size === 4) view.setUint32(at, value, true);
          else view.setUint16(at, value, true);
          at += size;
        }
        return new Uint8Array(view.buffer);
      };
      const local = header(0x04034b50, [], []);
      const central = header(0x02014b50, [[20, 2]], [[0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]);
      parts.push(local, name, data);
      directory.push(central, name);
      offset += local.length + name.length + data.length;
      directorySize += central.length + name.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...directory, end.buffer], { type: "application/zip" });
  };

  /** Loads all files of the paid website and saves them as a ZIP file. */
  NW.downloadWebsite = async (sessionId, delivery) => {
    const bytes = (text) => new TextEncoder().encode(text);
    const german = NW.lang === "de";
    const assets = await Promise.all(
      delivery.assets.map(async ({ path, id }) => {
        const res = await fetch(`/api/file?session=${encodeURIComponent(sessionId)}&id=${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error("download");
        return [`website/${path}`, new Uint8Array(await res.arrayBuffer())];
      }),
    );
    const file = zip([
      [german ? "ANLEITUNG.txt" : "INSTRUCTIONS.txt", bytes(delivery.guide)],
      [german ? "BESTELLUNG.txt" : "ORDER.txt", bytes(delivery.confirmation)],
      ...Object.entries(delivery.files).map(([path, content]) => [`website/${path}`, bytes(content)]),
      ...assets,
    ]);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "cyavo-website.zip";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  };
})();
