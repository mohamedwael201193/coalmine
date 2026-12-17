import { useEffect } from 'react';
import { Nav } from '../ui/Nav';
import { useNet } from '../ui/NetContext';
import { Hero } from '../ui/landing/Hero';
import { Canary, Faq, Footer, Now, Proof, Thieves } from '../ui/landing/Sections';
import { Import, KeyVsSeed, Limits, MainnetRun, Scenarios, WhyNow } from '../ui/landing/Story';
import { useLive } from '../ui/landing/useLive';

/** The idea and the mainnet proof first, then the two cases, the comparison, the limits, the live Hall of Thieves, then the background. */
export default function Landing() {
  const { net } = useNet();
  const live = useLive(net);
  // The page is lazy-loaded, so a link such as /#mainnet-proof lands before its section exists: scroll once it does.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 60);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <>
      <Nav />
      <main>
        <Hero live={live} />
        <MainnetRun />
        <Scenarios />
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
