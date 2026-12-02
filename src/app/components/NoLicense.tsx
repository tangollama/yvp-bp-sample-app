export const LICENSES_URL = 'https://platform.youversion.com/platform/licenses'

/** Shown when the loaded catalog is empty: the app key has not accepted the video license. */
export default function NoLicense() {
  return (
    <p>
      This app key has no BibleProject videos — accept the video license at{' '}
      <a href={LICENSES_URL} target="_blank" rel="noopener">
        {LICENSES_URL}
      </a>
    </p>
  )
}
