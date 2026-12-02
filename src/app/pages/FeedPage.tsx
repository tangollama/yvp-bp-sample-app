// PLACEHOLDER: Task 9 replaces this page.
import { useParams } from 'react-router-dom'

export default function FeedPage() {
  const { ref } = useParams()
  return (
    <section className="page-stub">
      <p className="eyebrow">Feed · placeholder</p>
      <h1>Swipe feed for {ref}</h1>
    </section>
  )
}
