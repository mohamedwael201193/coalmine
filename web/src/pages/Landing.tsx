import { Nav } from '../ui/Nav';
import { useNet } from '../ui/NetContext';
import { Hero } from '../ui/landing/Hero';
import { Canary, Faq, Footer, Mechanism, Now, Proof, Thieves, TwoOutcomes } from '../ui/landing/Sections';
import { useLive } from '../ui/landing/useLive';

/** Nine sections: hero, live figures, mechanism, two outcomes, Hall of Thieves, canary, proof, FAQ, footer. */
export default function Landing() {
  const { net } = useNet();
  const live = useLive(net);
  return (
    <>
      <Nav />
      <main>
        <Hero live={live} />
        <Now live={live} />
        <Mechanism />
        <TwoOutcomes />
        <Thieves live={live} />
        <Canary live={live} />
        <Proof />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
