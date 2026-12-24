import React, { useContext } from 'react';
import DocBreadcrumbs from '@theme-original/DocBreadcrumbs';
import DocContext from '@site/src/components/DocContext';
import PageActions from '@site/src/components/PageActions';
import ThemeToggle from '@site/src/components/ThemeToggle';

export default function DocBreadcrumbsWrapper(props) {
  const inDoc = useContext(DocContext);
  return (
    <div className="pd-topbar">
      <DocBreadcrumbs {...props} />
      {inDoc ? (
        <PageActions />
      ) : (
        <div className="pd-actions">
          <ThemeToggle />
        </div>
      )}
    </div>
  );
}
