import { useState, useEffect, useCallback } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

// Custom Bulk Add amounts, saved per account in users/{uid}/settings/bulkAdd.
export function useBulkAmounts(userId) {
  const [amounts, setAmounts] = useState(null); // null = not loaded yet

  useEffect(() => {
    setAmounts(null);
    if (!userId) return undefined;
    return onSnapshot(
      doc(db, 'users', userId, 'settings', 'bulkAdd'),
      { includeMetadataChanges: true },
      (snap) => {
        // An empty cache doesn't prove nothing is saved; wait for the server.
        if (!snap.exists() && snap.metadata.fromCache) return;
        setAmounts(snap.data()?.customAmounts ?? []);
      },
      (err) => console.error('Could not load saved amounts', err)
    );
  }, [userId]);

  const saveAmounts = useCallback(
    (list) => setDoc(doc(db, 'users', userId, 'settings', 'bulkAdd'), { customAmounts: list }),
    [userId]
  );

  return { amounts, saveAmounts };
}