// frontend\src\components\FormSection.js
const FormSection = ({ icon: Icon, title, children, className = "" }) => (
  <div className={`card mb-4 ${className}`}>
    <div className="card-header">
      <h5 className="mb-0">
        {Icon && <Icon className="me-2" />}
        {title}
      </h5>
    </div>
    <div className="card-body">{children}</div>
  </div>
);

export default FormSection;