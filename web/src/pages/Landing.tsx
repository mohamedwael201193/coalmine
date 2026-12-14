import { Nav } from '../ui/Nav';
import { Hero } from '../ui/landing/Hero';
import { Strip, StripNote } from '../ui/landing/Strip';
import { Story } from '../ui/landing/Story';
import { Shatter } from '../ui/landing/Shatter';
import { Stage } from '../ui/landing/Stage';
import { ProofWall } from '../ui/landing/ProofWall';
import { Judges, Faq, Final, Footer } from '../ui/landing/Closing';

export default function Landing() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Strip />
        <StripNote />
        <Story />
        <Shatter />
        <Stage />
        <ProofWall />
        <Judges />
        <Faq />
      </main>
      <Final />
      <Footer />
    </>
  );
}
