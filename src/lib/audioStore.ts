const DB_NAME = "presentation-rehearsal-tool";
const STORE_NAME = "recordings";
const DB_VERSION = 1;

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      reject(request.error ?? new Error("IndexedDB를 열지 못했습니다."));
    };

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };
  });
}

export async function saveRecordingBlob(recordingId: string, blob: Blob) {
  const database = await openDatabase();

  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(blob, recordingId);

    request.onerror = () => {
      reject(request.error ?? new Error("녹음 파일 저장에 실패했습니다."));
    };

    transaction.oncomplete = () => {
      resolve();
      database.close();
    };

    transaction.onerror = () => {
      reject(transaction.error ?? new Error("녹음 파일 저장에 실패했습니다."));
      database.close();
    };
  });
}

export async function loadRecordingBlob(recordingId: string) {
  const database = await openDatabase();

  return new Promise<Blob | null>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(recordingId);

    request.onerror = () => {
      reject(request.error ?? new Error("녹음 파일 조회에 실패했습니다."));
    };

    request.onsuccess = () => {
      resolve((request.result as Blob | undefined) ?? null);
    };

    transaction.oncomplete = () => {
      database.close();
    };

    transaction.onerror = () => {
      reject(transaction.error ?? new Error("녹음 파일 조회에 실패했습니다."));
      database.close();
    };
  });
}
