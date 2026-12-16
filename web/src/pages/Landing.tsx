import { Nav } from '../ui/Nav';
import { useNet } from '../ui/NetContext';
import { Hero } from '../ui/landing/Hero';
import { Canary, Faq, Footer, Now, Proof, Thieves } from '../ui/landing/Sections';
import { Import, KeyVsSeed, Limits, MainnetRun, Scenarios, WhyNow } from '../ui/landing/Story';
import { useLive } from '../ui/landing/useLive';

/** The idea in ten seconds, the two cases, the comparison, the limits, the live Hall of Thieves, then the background. */
export default function Landing() {
  const { net } = useNet();
  const live = useLive(net);
  return (
    <>
      <Nav />
      <main>
        <Hero live={live} />
        <Scenarios />
        <MainnetRun />
        <KeyVsSeed />
        <Limits />
        <Thieves live={live} />
        <Now live={live} />
        <Import />
        <WhyNow />
        <Canary live={live} />
        <Proof />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
