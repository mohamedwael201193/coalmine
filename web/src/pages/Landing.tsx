import { Nav } from '../ui/Nav';
import { useNet } from '../ui/NetContext';
import { Hero } from '../ui/landing/Hero';
import { Canary, Faq, Footer, Now, Proof, Thieves } from '../ui/landing/Sections';
import { FirstProof, Import, KeyVsSeed, Limits, Tracks, WhyNow } from '../ui/landing/Story';
import { useLive } from '../ui/landing/useLive';

/** The judge reads the refused thief first, then why it matters, then how, then the limits. */
export default function Landing() {
  const { net } = useNet();
  const live = useLive(net);
  return (
    <>
      <Nav />
      <main>
        <Hero live={live} />
        <FirstProof />
        <WhyNow />
        <Tracks />
        <Now live={live} />
        <KeyVsSeed />
        <Thieves live={live} />
        <Import />
        <Canary live={live} />
        <Proof />
        <Limits />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
