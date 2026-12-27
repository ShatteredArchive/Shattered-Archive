import { useState } from 'react';
import { useService } from '../service/serviceState';
import PublishDialog from './PublishDialog';
import ReplaceDialog from './ReplaceDialog';
import WorldSwitcher from './WorldSwitcher';
import styles from '../../styles/AccountBar.module.scss';

/**
 * Who the shared map thinks you are: a sign-in link for a viewer (the hub's own page does the signing in), the account and its tier for
 * someone signed in, and the server's own words when the hub or the role file is not available. Nothing here decides what you may do:
 * the server reports that, and the controls follow it.
 */

export default function AccountBar() {
  const service = useService();
  const [replacing, setReplacing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  if (!service) return null;
  const { who, signOut, signInUrl, revision, dirty, busy, publishInfo, publishBlocked, publishFolderWarning } = service;
  const canPublish = who.can.publish && publishInfo?.enabled === true;

  return (
    <div className={styles.bar} role="group" aria-label="Account">
      <WorldSwitcher />
      <span className={styles.revision} title="The shared map's revision this page is based on">
        Shared map r{revision}
        {dirty ? ' · unsaved changes' : ''}
      </span>
      {who.can.replace && (
        <button type="button" disabled={busy !== 'idle'} onClick={() => setReplacing(true)}>
          Replace from source…
        </button>
      )}
      {who.can.replace && replacing && <ReplaceDialog onClose={() => setReplacing(false)} />}
      {canPublish && (
        <>
          {publishInfo.publishedRevision !== null && (
            <span className={styles.published} title="The saved revision that was last published from this editor">
              Published r{publishInfo.publishedRevision}
            </span>
          )}
          <button type="button" disabled={publishBlocked !== null} title={publishBlocked ?? 'Write the saved map as the files the web game client and the mobile client read'} onClick={() => setPublishing(true)}>
            Publish…
          </button>
          {publishBlocked !== null && publishBlocked.startsWith('Save to server') && <span role="status">{publishBlocked}</span>}
          {publishFolderWarning !== null && (
            <span role="status" className={styles.warn}>
              {publishFolderWarning}
            </span>
          )}
        </>
      )}
      {canPublish && publishing && <PublishDialog onClose={() => setPublishing(false)} />}
      {who.signedIn ? (
        <>
          <span className={styles.who}>{who.username}</span>
          <span className={styles.tier}>({who.tier ?? 'user'})</span>
          <button type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </>
      ) : (
        <>
          <span className={styles.tier}>View only</span>
          {who.signInAvailable && (
            <a className={styles.signin} href={signInUrl}>
              Sign in
            </a>
          )}
        </>
      )}
      {who.hubUnavailable && <span role="status">The sign-in service is not answering, so changes cannot be saved right now.</span>}
      {who.rolesLocked && <span role="status">Roles for this map could not be read, so changes are paused.</span>}
    </div>
  );
}
