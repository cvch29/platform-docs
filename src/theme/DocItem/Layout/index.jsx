import React from 'react';
import Layout from '@theme-original/DocItem/Layout';
import DocContext from '@site/src/components/DocContext';

export default function LayoutWrapper(props) {
  return (
    <DocContext.Provider value>
      <Layout {...props} />
    </DocContext.Provider>
  );
}
