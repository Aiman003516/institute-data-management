// src/components/reports/GenerateInstallmentsReport.tsx
import React, { useState, useMemo } from 'react';
import SearchableSelect from '../common/SearchableSelect'; // Assuming this path is correct

interface Batch {
    id: string;
    sessionName: string;
}

interface GenerateInstallmentsReportProps {
    batches: Batch[];
}

const GenerateInstallmentsReport: React.FC<GenerateInstallmentsReportProps> = ({ batches }) => {
    const [selectedBatchId, setSelectedBatchId] = useState<string>('');
    const [isLoading, setIsLoading] = useState(false);
    
    const batchOptions = useMemo(() => {
        return [{ value: '', label: 'اختر دفعة' }, ...batches.map(b => ({ value: b.id, label: b.sessionName }))];
    }, [batches]);

    const handleGenerate = () => {
        if (!selectedBatchId) {
            alert("الرجاء اختيار دفعة أولاً.");
            return;
        }
        setIsLoading(true);
        console.log(`Starting installment generation for batch ID: ${selectedBatchId}`);
        // Placeholder for the actual Cloud Function call or logic
        alert(`سيتم هنا تنفيذ منطق إنشاء الأقساط للدفعة المحددة.`);
        setIsLoading(false);
    };

    return (
        <div className="border p-6 rounded-lg shadow-sm">
            <h3 className="text-xl font-semibold mb-4 text-theme-dark-primary">إنشاء الأقساط الشهرية للدفعات</h3>
            <p className="text-gray-600 mb-6">
                هذه الأداة تقوم بإنشاء سجلات الأقساط الشهرية لجميع الطلاب المسجلين في دفعة معينة ولم يتم إنشاء أقساط لهم مسبقاً.
            </p>

            <div className="flex flex-wrap gap-4 mb-6 items-end max-w-lg">
                <div className="flex-grow">
                    <label htmlFor="batch-select" className="block text-sm font-medium text-gray-700 mb-1">اختر الدفعة:</label>
                    <SearchableSelect
                        options={batchOptions}
                        value={selectedBatchId}
                        onChange={setSelectedBatchId}
                        placeholder="اختر الدفعة لإنشاء الأقساط"
                    />
                </div>
                <div className="flex-shrink-0">
                    <button
                        onClick={handleGenerate}
                        disabled={isLoading || !selectedBatchId}
                        className="bg-blue-600 text-white font-semibold py-2 px-4 rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
                    >
                        {isLoading ? 'جاري الإنشاء...' : 'إنشاء الأقساط'}
                    </button>
                </div>
            </div>
            <div className="mt-4 p-4 bg-yellow-50 border-r-4 border-yellow-400 text-yellow-800 rounded">
                <p className="font-bold">ملاحظة هامة:</p>
                <p className="text-sm">هذه العملية لا يمكن التراجع عنها. يرجى التأكد من اختيار الدفعة الصحيحة قبل المتابعة.</p>
            </div>
        </div>
    );
};

export default GenerateInstallmentsReport;