// frontend/src/pages/Calculators/Calculators.js
import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import DevelopmentTime from "./components/DevelopmentTime";
import VolumeMixer from "./components/VolumeMixer";
import TemperatureTime from "./components/TemperatureTime";
import Exposure from "./components/Exposure";
import PushPull from "./components/PushPull";
import { DevelopmentTimeResult } from "./components/DevelopmentTime/DevelopmentTime";
import { VolumeMixerResult } from "./components/VolumeMixer/VolumeMixer";
import { TemperatureTimeResult } from "./components/TemperatureTime/TemperatureTime";
import { ExposureResult } from "./components/Exposure/Exposure";
import { PushPullResult } from "./components/PushPull/PushPull";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import HelpLink from "../../components/HelpLink";
import { usePageTitle } from "../../hooks/usePageTitle";

// Результат храним как данные (плюс тип), а не как готовый JSX:
// иначе после смены языка на экране остаётся старый перевод
// до перезагрузки страницы.
const RESULT_VIEWS = {
  development: DevelopmentTimeResult,
  volume: VolumeMixerResult,
  temperature: TemperatureTimeResult,
  exposure: ExposureResult,
  pushPull: PushPullResult,
};

// Общий каркас страниц калькуляторов: выбирает калькулятор по адресу
// (/calc/...), держит результат расчёта и выводит нужный ResultView.
// Вкладок-переключателей здесь больше нет — каждый калькулятор открывается
// своим маршрутом.
const CALCULATORS = [
  { id: "development", title: "calculators.development.title" },
  { id: "volume", title: "calculators.volume.title" },
  { id: "temperature", title: "calculators.temperature.title" },
  { id: "exposure", title: "calculators.exposure.title" },
  { id: "pushPull", title: "calculators.pushPull.title" },
];

export const CALCULATOR_IDS = CALCULATORS.map((item) => item.id);

const isCalculatorId = (value) => CALCULATOR_IDS.includes(value);
const titleKeyFor = (id) =>
  CALCULATORS.find((item) => item.id === id)?.title ||
  "calculators.development.title";

const Calculators = () => {
  const { calculator: calculatorParam } = useParams();
  // Адрес — источник правды: /calc/volume открывает объём, неизвестный
  // сегмент (опечатка) даёт калькулятор по умолчанию.
  const activeCalculator = isCalculatorId(calculatorParam)
    ? calculatorParam
    : "development";
  const [result, setResult] = useState(null);

  usePageTitle(titleKeyFor(activeCalculator));

  useEffect(() => {
    setResult(null);
  }, [activeCalculator]);

  const handleCalculate = (data) => {
    setResult(data);
  };

  const calculators = {
    development: <DevelopmentTime onCalculate={handleCalculate} />,
    volume: <VolumeMixer onCalculate={handleCalculate} />,
    temperature: <TemperatureTime onCalculate={handleCalculate} />,
    exposure: <Exposure onCalculate={handleCalculate} />,
    pushPull: <PushPull onCalculate={handleCalculate} />,
  };

  const ResultView = result ? RESULT_VIEWS[result.kind] : null;

  return (
    <div className="container mt-4">
      <div className="d-flex justify-content-end mb-3">
        <HelpLink article="calcs" />
      </div>

      <div className="card">
        <div className="card-body">{calculators[activeCalculator]}</div>
      </div>

      {ResultView && (
        <div className="card mt-4">
          <div className="card-body">
            <ResultView data={result} />
          </div>
        </div>
      )}
      <ScrollToTopButton />
    </div>
  );
};

export default Calculators;
