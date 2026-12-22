// frontend\src\pages\ChemicalForm.js
import { useState, useEffect } from "react";
import { useNavigate, useParams, useSearchParams, useLocation } from "react-router-dom";
import {
  BiArrowBack,
  BiInfoCircle,
  BiNote,
  BiSave,
  BiSolidFlask,
  BiTime,
} from "react-icons/bi";
import api from "../../api/api";
import { Trans, useTranslation } from "react-i18next";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useLanguage } from "../../hooks/useLanguage";
import { useAuth } from "../../hooks/useAuth";
import { CHEMICALS_API, CHEMICAL_TYPES_API } from "../../constants";
import { toast } from "react-toastify";
import Loader from "../../components/Loader";
import DataUnavailable from "../../components/DataUnavailable";
import FormSection from "../../components/FormSection";
import { normalizeDilution } from "../../utils/dilutionUtils";
import { getChemicalTypeName } from "../../utils/chemicalTypeUtils";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import { useInvalidateQueries } from "../../hooks/useInvalidateQueries";
import { useBeforeUnload, useFormDirty } from "../../hooks/useUnsavedChanges";
import UnsavedChangesGuard from "../../components/UnsavedChangesGuard";
import { queryKeys } from "../../queryClient";
import { urlFromListSearch } from "../../utils/filterUrl";

const ChemicalForm = () => {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { currency } = useAuth();
  const { id } = useParams();

  // Заголовок вкладки: при редактировании — не «добавление химиката».
  usePageTitle(
    id ? "chemicals.form.editTitle" : "chemicals.form.createTitle"
  );
  const [formData, setFormData] = useState({
    name: "",
    brand: "",
    chemical_type: "",
    accounting_type: "volume",
    state: "liquid",
    initial_quantity: "",
    quantity: "",
    unit: "ml",
    // Поля для ресурсного учета
    max_uses: 1,
    current_uses: 0,
    manufacturer_recommendation: "",
    // ИСПРАВЛЕНО: перемещены вверх
    barcode: "",
    price: "",
    // Остальные поля
    is_working_solution: false,
    dilution_ratio: "",
    stock_solution: "",
    production_date: "",
    expiry_date: "",
    storage_location: "",
    storage_conditions: "",
    purchase_date: "",
    notes: "",
  });
  const [chemicalTypes, setChemicalTypes] = useState([]);
  const [stockSolutions, setStockSolutions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Незавершённый ввод не должен пропадать при случайном закрытии вкладки
  // или уходе со страницы.
  const { isDirty, resetDirty, shouldBlock } = useFormDirty(formData, {
    enabled: !isLoading,
  });
  useBeforeUnload(isDirty);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  // Возврат — в тот же отфильтрованный список: фильтры живут в адресе.
  const listUrl = urlFromListSearch("/chemicals", location.state?.listSearch);
  // Список химии, его сводка и справочники перечитываются после сохранения.
  const invalidateLists = useInvalidateQueries();
  
  const urlChemicalType = searchParams.get("chemical_type") || "";
  const isEditing = Boolean(id);

  useEffect(() => {
    const loadData = async () => {
      try {
        setIsLoading(true);
        setLoadError(false);
        const [typesResponse, chemicalsResponse] = await Promise.all([
          api.get(CHEMICAL_TYPES_API),
          api.get(`${CHEMICALS_API}?per_page=100`),
        ]);

        setChemicalTypes(typesResponse.data);

        const chemicalsData = Array.isArray(chemicalsResponse.data)
          ? chemicalsResponse.data
          : chemicalsResponse.data.results || [];
        const stockSolutionsData = chemicalsData.filter(
          (chem) => !chem.is_working_solution
        );
        setStockSolutions(stockSolutionsData);

        if (isEditing) {
          const chemicalResponse = await api.get(`${CHEMICALS_API}${id}/`);
          const chemical = chemicalResponse.data;
          
          const formatDateForInput = (dateString) => {
            if (!dateString) return "";
            return dateString.split("T")[0];
          };

          setFormData({
            name: chemical.name || "",
            brand: chemical.brand || "",
            chemical_type: chemical.chemical_type || "",
            accounting_type: chemical.accounting_type || "volume",
            state: chemical.state || "liquid",
            initial_quantity: chemical.initial_quantity || "",
            quantity: chemical.quantity || "",
            unit: chemical.unit || "ml",
            max_uses: chemical.max_uses || 1,
            current_uses: chemical.current_uses || 0,
            manufacturer_recommendation: chemical.manufacturer_recommendation || "",
            barcode: chemical.barcode || "",
            price: chemical.price || "",
            is_working_solution: chemical.is_working_solution || false,
            dilution_ratio: normalizeDilution(chemical.dilution_ratio) || "",
            stock_solution: chemical.stock_solution || "",
            production_date: formatDateForInput(chemical.production_date),
            expiry_date: formatDateForInput(chemical.expiry_date),
            storage_location: chemical.storage_location || "",
            storage_conditions: chemical.storage_conditions || "",
            purchase_date: formatDateForInput(chemical.purchase_date),
            notes: chemical.notes || "",
          });
        } else {
          // Если это создание нового химиката и есть параметр chemical_type в URL
          if (urlChemicalType) {
            setFormData(prev => ({
              ...prev,
              chemical_type: urlChemicalType
            }));
          }
        }
      } catch (error) {
        console.error("Ошибка загрузки данных формы химиката:", error);
        setLoadError(true);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, [id, isEditing, urlChemicalType, reloadToken]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    
    const newValue = type === "checkbox" ? checked : value;
    
    setFormData(prev => ({
      ...prev,
      [name]: newValue
    }));

    // При смене типа учета сбрасываем соответствующие поля
    if (name === 'accounting_type') {
      if (newValue === 'volume') {
        setFormData(prev => ({
          ...prev,
          max_uses: 1,
          current_uses: 0,
          manufacturer_recommendation: ""
        }));
      } else {
        setFormData(prev => ({
          ...prev,
          initial_quantity: prev.initial_quantity || "",
          quantity: prev.quantity || ""
        }));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const submitData = {
        ...formData,
        initial_quantity: formData.initial_quantity ? parseFloat(formData.initial_quantity) : 0,
        quantity: formData.quantity ? parseFloat(formData.quantity) : 0,
        max_uses: parseInt(formData.max_uses) || 1,
        current_uses: parseInt(formData.current_uses) || 0,
        manufacturer_recommendation: formData.manufacturer_recommendation ? parseInt(formData.manufacturer_recommendation) : null,
        price: formData.price ? parseFloat(formData.price) : null,
        production_date: formData.production_date || null,
        expiry_date: formData.expiry_date || null,
        purchase_date: formData.purchase_date || null,
        stock_solution: formData.stock_solution || null,
      };

      console.log("Отправляемые данные:", submitData);

      let response;
      if (isEditing) {
        response = await api.put(`${CHEMICALS_API}${id}/`, submitData);
        console.log("Химикат обновлен:", response.data);
        toast.success(t("chemicals.form.messages.updated"));
      } else {
        response = await api.post(CHEMICALS_API, submitData);
        console.log("Химикат создан:", response.data);
        toast.success(t("chemicals.form.messages.created"));
      }

      invalidateLists(queryKeys.chemicals);
      resetDirty();
      navigate(listUrl);

    } catch (error) {
      console.error("Ошибка сохранения:", error);
      console.error("Детали ошибки:", error.response?.data);
      
      if (error.response?.status === 400) {
        const errors = error.response.data;
        const errorMessages = Object.values(errors).flat().join(", ");
        toast.error(
          t("chemicals.form.messages.validation", { errors: errorMessages })
        );
      } else if (error.response?.status === 401) {
        toast.error(t("chemicals.form.messages.auth"));
      } else if (error.response?.status === 500) {
        toast.error(t("chemicals.form.messages.server"));
      } else {
        toast.error(t("chemicals.form.messages.saveError"));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <Loader />;
  }

  if (loadError) {
    return (
      <div className="container mt-4">
        <DataUnavailable
          title={t("chemicals.form.unavailableTitle")}
          message={t("chemicals.form.unavailableMessage")}
          onRetry={() => setReloadToken((value) => value + 1)}
        />
      </div>
    );
  }

  return (
    <div className="container mt-4">
      <div className="d-flex align-items-center gap-2 mb-4">
        <h2 className="mb-0">
          <BiSolidFlask className="me-2" />
          {isEditing
            ? t("chemicals.form.editTitle")
            : t("chemicals.form.createTitle")}
        </h2>
      </div>

      <form onSubmit={handleSubmit}>
        <FormSection icon={BiInfoCircle} title={t("chemicals.form.sectionMain")}>
            {/* Первый ряд - 3 поля */}
            <div className="row g-3">
              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="name" className="form-label">
                    {t("chemicals.form.name")} *
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    required
                  />
                  <div className="form-text">
                    {t("chemicals.form.nameHint")}
                  </div>
                </div>
              </div>

              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="brand" className="form-label">
                    {t("chemicals.form.brand")}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="brand"
                    name="brand"
                    value={formData.brand}
                    onChange={handleChange}
                  />
                  <div className="form-text">
                    {t("chemicals.form.brandPlaceholder")}
                  </div>
                </div>
              </div>

              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="barcode" className="form-label">
                    {t("chemicals.form.barcode")}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="barcode"
                    name="barcode"
                    value={formData.barcode}
                    onChange={handleChange}
                  />
                  <div className="form-text">
                    {t("chemicals.form.barcodeHint")}
                  </div>
                </div>
              </div>
            </div>

            {/* Второй ряд - 3 поля */}
            <div className="row g-3">
              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="chemical_type" className="form-label">
                    {t("chemicals.form.type")} *
                  </label>
                  <select
                    className="form-select"
                    id="chemical_type"
                    name="chemical_type"
                    value={formData.chemical_type}
                    onChange={handleChange}
                    required
                  >
                    <option value="">{t("chemicals.form.chooseType")}</option>
                    {chemicalTypes.map((type) => (
                      <option key={type.id} value={type.id}>
                        {getChemicalTypeName(type, language)}
                      </option>
                    ))}
                  </select>
                  <div className="form-text">
                    {t("chemicals.form.typeHint")}
                  </div>
                </div>
              </div>

              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="state" className="form-label">
                    {t("chemicals.form.state")} *
                  </label>
                  <select
                    className="form-select"
                    id="state"
                    name="state"
                    value={formData.state}
                    onChange={handleChange}
                    required
                  >
                    <option value="liquid">{t("chemicals.state.liquid")}</option>
                    <option value="powder">{t("chemicals.state.powder")}</option>
                    <option value="concentrate">{t("chemicals.state.concentrate")}</option>
                  </select>
                </div>
              </div>

              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="price" className="form-label">
                    {t("chemicals.form.price")} ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    className="form-control"
                    id="price"
                    name="price"
                    value={formData.price}
                    onChange={handleChange}
                    min="0"
                  />
                  <div className="form-text">
                    {t("chemicals.form.priceHint")}
                  </div>
                </div>
              </div>
            </div>
        </FormSection>

        <FormSection icon={BiSolidFlask} title={t("chemicals.form.sectionStock")}>
            <div className="row mb-4">
              <div className="col-12">
                <div className="card bg-light">
                  <div className="card-body">
                    <h6 className="card-title">{t("chemicals.form.accountingType")}</h6>
                    <div className="row">
                      <div className="col-md-6">
                        <div className="mb-3">
                          <select
                            className="form-select"
                            id="accounting_type"
                            name="accounting_type"
                            value={formData.accounting_type}
                            onChange={handleChange}
                          >
                            <option value="volume">{t("chemicals.form.accountingVolume")}</option>
                            <option value="resource">{t("chemicals.form.accountingResource")}</option>
                          </select>
                          <div className="form-text">
                            {formData.accounting_type === 'volume' 
                              ? t("chemicals.form.accountingVolumeHint")
                              : t("chemicals.form.accountingResourceHint")
                            }
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Поля для ресурсного учета */}
                    {formData.accounting_type === 'resource' && (
                      <div className="row mt-3">
                        <div className="col-md-4">
                          <div className="mb-3">
                            <label htmlFor="max_uses" className="form-label">
                              {t("chemicals.form.maxUses")} *
                            </label>
                            <input
                              type="number"
                              className="form-control"
                              id="max_uses"
                              name="max_uses"
                              value={formData.max_uses}
                              onChange={handleChange}
                              min="1"
                              required
                            />
                            <div className="form-text">
                              {t("chemicals.form.maxUsesHint")}
                            </div>
                          </div>
                        </div>

                        <div className="col-md-4">
                          <div className="mb-3">
                            <label htmlFor="current_uses" className="form-label">
                              {t("chemicals.form.currentUses")}
                            </label>
                            <input
                              type="number"
                              className="form-control"
                              id="current_uses"
                              name="current_uses"
                              value={formData.current_uses}
                              onChange={handleChange}
                              min="0"
                            />
                            <div className="form-text">
                              {t("chemicals.form.currentUsesHint")}
                            </div>
                          </div>
                        </div>

                        <div className="col-md-4">
                          <div className="mb-3">
                            <label htmlFor="manufacturer_recommendation" className="form-label">
                              {t("chemicals.form.manufacturerRecommendation")}
                            </label>
                            <input
                              type="number"
                              className="form-control"
                              id="manufacturer_recommendation"
                              name="manufacturer_recommendation"
                              value={formData.manufacturer_recommendation}
                              onChange={handleChange}
                              min="1"
                            />
                            <div className="form-text">
                              {t("chemicals.form.manufacturerRecommendationPlaceholder")}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Количества */}
            <div className="row g-3">
              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="initial_quantity" className="form-label">
                    {t("chemicals.form.initialQuantity")} *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    className="form-control"
                    id="initial_quantity"
                    name="initial_quantity"
                    value={formData.initial_quantity}
                    onChange={handleChange}
                    required
                    min="0"
                  />
                  <div className="form-text">
                    {formData.accounting_type === 'volume' 
                      ? t("chemicals.form.initialQuantityHintVolume")
                      : t("chemicals.form.initialQuantityHintSolution")
                    }
                  </div>
                </div>
              </div>

              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="quantity" className="form-label">
                    {t("chemicals.form.currentQuantity")} *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    className="form-control"
                    id="quantity"
                    name="quantity"
                    value={formData.quantity}
                    onChange={handleChange}
                    required
                    min="0"
                  />
                  <div className="form-text">
                    {formData.accounting_type === 'volume' 
                      ? t("chemicals.form.currentQuantityHintVolume")
                      : t("chemicals.form.currentQuantityHintSolution")
                    }
                  </div>
                </div>
              </div>

              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="unit" className="form-label">
                    {t("chemicals.form.unit")} *
                  </label>
                  <select
                    className="form-select"
                    id="unit"
                    name="unit"
                    value={formData.unit}
                    onChange={handleChange}
                    required
                  >
                    <option value="ml">{t("chemicals.units.ml")}</option>
                    <option value="l">{t("chemicals.units.l")}</option>
                    <option value="g">{t("chemicals.units.g")}</option>
                    <option value="kg">{t("chemicals.units.kg")}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Рабочий раствор */}
            <div className="row g-3">
              <div className="col-md-6">
                <div className="mb-3 form-check">
                  <input
                    type="checkbox"
                    className="form-check-input"
                    id="is_working_solution"
                    name="is_working_solution"
                    checked={formData.is_working_solution}
                    onChange={handleChange}
                  />
                  <label className="form-check-label" htmlFor="is_working_solution">
                    {t("chemicals.form.isWorkingSolution")}
                  </label>
                </div>
              </div>
            </div>

            {formData.is_working_solution && (
              <div className="row">
                <div className="col-md-6">
                  <div className="mb-3">
                    <label htmlFor="dilution_ratio" className="form-label">
                      {t("chemicals.form.dilutionRatio")}
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      id="dilution_ratio"
                      name="dilution_ratio"
                      value={formData.dilution_ratio}
                      onChange={handleChange}
                      onBlur={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          dilution_ratio: normalizeDilution(e.target.value),
                        }))
                      }
                      placeholder={t("chemicals.form.dilutionPlaceholder")}
                    />
                    <div className="form-text">
                      <code>1+1</code>, <code>1+50</code>,{" "}
                      <Trans
                        i18nKey="chemicals.form.dilutionHint"
                        components={{ code: <code /> }}
                      />
                    </div>
                  </div>
                </div>

                <div className="col-md-6">
                  <div className="mb-3">
                    <label htmlFor="stock_solution" className="form-label">
                      {t("chemicals.form.sourceSolution")}
                    </label>
                    <select
                      className="form-select"
                      id="stock_solution"
                      name="stock_solution"
                      value={formData.stock_solution}
                      onChange={handleChange}
                    >
                      <option value="">{t("chemicals.form.chooseSourceSolution")}</option>
                      {stockSolutions.map((chemical) => (
                        <option key={chemical.id} value={chemical.id}>
                          {chemical.brand} {chemical.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

        </FormSection>

        <FormSection icon={BiTime} title={t("chemicals.form.sectionDates")}>
            {/* Даты */}
            <div className="row g-3">
              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="production_date" className="form-label">
                    {formData.is_working_solution
                      ? t("chemicals.form.datePrepared")
                      : t("chemicals.form.dateProduced")}
                  </label>
                  <input
                    type="date"
                    className="form-control"
                    id="production_date"
                    name="production_date"
                    value={formData.production_date}
                    onChange={handleChange}
                  />
                  <div className="form-text">
                    {formData.is_working_solution
                      ? t("chemicals.form.dateHintPrepared")
                      : t("chemicals.form.dateHintProduced")}
                  </div>
                </div>
              </div>

              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="expiry_date" className="form-label">
                    {t("chemicals.form.expiry")}
                  </label>
                  <input
                    type="date"
                    className="form-control"
                    id="expiry_date"
                    name="expiry_date"
                    value={formData.expiry_date}
                    onChange={handleChange}
                  />
                  <div className="form-text">{t("chemicals.form.expiryHint")}</div>
                </div>
              </div>

              <div className="col-md-4">
                <div className="mb-3">
                  <label htmlFor="purchase_date" className="form-label">
                    {t("chemicals.form.purchaseDate")}
                  </label>
                  <input
                    type="date"
                    className="form-control"
                    id="purchase_date"
                    name="purchase_date"
                    value={formData.purchase_date}
                    onChange={handleChange}
                  />
                </div>
              </div>
            </div>

            {/* Хранение */}
            <div className="row g-3">
              <div className="col-md-6">
                <div className="mb-3">
                  <label htmlFor="storage_location" className="form-label">
                    {t("chemicals.form.storageLocation")}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="storage_location"
                    name="storage_location"
                    value={formData.storage_location}
                    onChange={handleChange}
                    placeholder={t("chemicals.form.storageLocationPlaceholder")}
                  />
                  <div className="form-text">{t("chemicals.form.storageLocationHint")}</div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="mb-3">
                  <label htmlFor="storage_conditions" className="form-label">
                    {t("chemicals.form.storageConditions")}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    id="storage_conditions"
                    name="storage_conditions"
                    value={formData.storage_conditions}
                    onChange={handleChange}
                    placeholder={t("chemicals.form.storageConditionsPlaceholder")}
                  />
                </div>
              </div>
            </div>
        </FormSection>

        <FormSection icon={BiNote} title={t("chemicals.form.sectionNotes")}>
              <textarea
                className="form-control"
                id="notes"
                name="notes"
                rows="4"
                value={formData.notes}
                onChange={handleChange}
                placeholder={t("chemicals.form.notesPlaceholder")}
              ></textarea>
        </FormSection>

            <div className="d-flex justify-content-between mb-4">
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => navigate(listUrl)}
                disabled={isSubmitting}
              >
                <BiArrowBack className="me-1" /> {t("actions.back")}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting}
              >
                <BiSave className="me-1" />
                {isSubmitting
                  ? t("actions.saving")
                  : isEditing
                  ? t("actions.save")
                  : t("actions.add")}
              </button>
            </div>
          </form>
      <UnsavedChangesGuard shouldBlock={shouldBlock} />
      <ScrollToTopButton />
    </div>
  );
};

export default ChemicalForm;