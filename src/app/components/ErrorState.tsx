import { ApiError, RateLimitError } from '../../api/http'

function describe(error: Error): { title: string; detail: string } {
  if (error instanceof RateLimitError) {
    return { title: 'Busy, try again in a moment', detail: 'The API is getting a lot of requests right now.' }
  }
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
    return { title: 'This app key was not accepted', detail: 'Check VITE_YVP_APP_KEY in your .env file.' }
  }
  return { title: 'Something went wrong', detail: error.message }
}

export default function ErrorState({ error, onRetry }: { error: Error; onRetry(): void }) {
  const { title, detail } = describe(error)
  return (
    <div className="state" role="alert">
      <h2 className="state__title">{title}</h2>
      <p className="state__detail">{detail}</p>
      <button type="button" className="btn btn--primary" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}
