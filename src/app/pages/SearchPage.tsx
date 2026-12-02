// PLACEHOLDER: Task 8 replaces this page.
import { useSearchParams } from 'react-router-dom'

export default function SearchPage() {
  const [params] = useSearchParams()
  return (
    <section className="page-stub">
      <p className="eyebrow">Search · placeholder</p>
      <h1>Results for “{params.get('q') ?? ''}”</h1>
    </section>
  )
}
