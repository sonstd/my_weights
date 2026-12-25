import type { ReactNode } from "react";

export const GUIDE_ID = "guide";

const TERMS: { question: string; answer: ReactNode }[] = [
  {
    question: "노이즈가 뭔가요?",
    answer: (
      <>
        <p>
          체지방이나 골격근의 변화가 아닌데도 체중계 숫자를 오르내리게 하는
          것들이에요. 하루 이틀 사이의 변화는 대부분 노이즈예요.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>마신 물, 땀, 소변</li>
          <li>아직 소화 중인 음식과 배변 여부</li>
          <li>짠 음식이나 탄수화물을 먹은 뒤 몸에 머무는 수분</li>
          <li>힘든 운동 뒤의 붓기, 생리 주기</li>
          <li>잰 시간과 옷차림</li>
        </ul>
        <p>
          체지방 1kg은 대략 7,000kcal가 넘는 에너지예요. 그래서 하룻밤 새 1kg이
          늘었다면 살이 쪘다기보다 수분이나 음식 무게일 가능성이 커요.
        </p>
      </>
    ),
  },
  {
    question: "주간 이동평균은 왜 보나요?",
    answer: (
      <>
        <p>
          그날을 포함한 최근 7일 체중의 평균이에요. 하루하루의 노이즈가 서로
          상쇄돼서, 하루 체중보다 실제 몸무게에 가까운 값을 볼 수 있어요.
        </p>
        <p>
          날마다 가장 오래된 하루가 빠지고 새 하루가 들어와요. 일주일을 통째로
          평균 내므로 주말에 많이 먹는 습관 같은 요일 차이도 줄어요. 대신 지난
          기록이 섞여 있어 실제 변화보다 며칠 늦게 따라와요.
        </p>
      </>
    ),
  },
  {
    question: "추세는 이동평균과 어떻게 다른가요?",
    answer: (
      <p>
        이동평균이 “요즘 몸무게가 얼마인지”라면, 추세는 “어느 방향으로 얼마나
        빨리 가고 있는지”예요. 최근 최대 4주의 기록 전체를 보기 때문에 하루
        이틀 늘어도 쉽게 흔들리지 않아요. 살이 빠지고 있는지는 추세로 판단하는
        게 가장 믿을 만해요.
      </p>
    ),
  },
  {
    question: "오늘의 노이즈(잔차)는 어떻게 읽나요?",
    answer: (
      <p>
        오늘 잰 체중에서 추세가 가리키는 체중을 뺀 값이에요. +0.8kg이라면 추세보다
        0.8kg 무겁게 재졌다는 뜻이고, 대개 수분이나 음식 때문이라 며칠 안에
        돌아와요. 어떤 요인 때문인지까지는 알 수 없어요.
      </p>
    ),
  },
  {
    question: "예측 범위 80%, 95%는 무슨 뜻인가요?",
    answer: (
      <p>
        지금 추세가 이어질 때 다음 날 체중이 들어갈 것으로 보는 범위예요. 80%는
        열 번 중 여덟 번쯤 맞는 범위이고, 95%는 더 자주 맞는 대신 더 넓어요. 이
        범위 안에서 늘었다면 걱정하지 않아도 돼요.
      </p>
    ),
  },
  {
    question: "더 정확하게 보려면 어떻게 재야 하나요?",
    answer: (
      <p>
        아침에 일어나 화장실에 다녀온 뒤, 먹거나 마시기 전에 비슷한 옷차림으로
        재면 노이즈가 줄어요. 하루 빠뜨려도 괜찮으니 꾸준히 적는 게 더 중요해요.
      </p>
    ),
  },
  {
    question: "이 서비스로 알 수 없는 것도 있나요?",
    answer: (
      <p>
        체중만으로는 줄어든 것이 체지방인지 근육인지 구분할 수 없어요. 식단을
        바꾼 직후나 생리 주기처럼 수분이 몇 주에 걸쳐 변하면 추세에도 섞일 수
        있어요. 건강이 걱정된다면 의료진과 상의하세요.
      </p>
    ),
  },
];

/** openFirst: 처음 쓰는 사람에게는 노이즈 설명을 펼쳐서 보여준다. */
export function Guide({ openFirst = false }: { openFirst?: boolean }) {
  return (
    <section id={GUIDE_ID} className="scroll-mt-6">
      <h2 className="text-lg font-semibold">숫자 읽는 법</h2>
      <div className="mt-3 border-t border-line">
        {TERMS.map(({ question, answer }, i) => (
          <details
            key={question}
            open={openFirst && i === 0}
            className="border-b border-line"
          >
            <summary className="cursor-pointer py-3 font-medium">
              {question}
            </summary>
            <div className="max-w-2xl space-y-3 pb-5 leading-relaxed text-ink-2">
              {answer}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
